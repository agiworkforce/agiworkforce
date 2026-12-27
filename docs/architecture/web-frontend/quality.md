# Quality and verification

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

Which tests and checks protect the website, what each one proves and what none of them proves. It is
for a designer, product manager or engineer who changes a page and wants to know what will notice a
mistake.

It does not own the rules of testing (`docs/standards/qa-governance.md`), the lanes of CI
(`docs/development/ci-and-deploys.md`), the steps a tester follows on a screen (`docs/qa/README.md`), the
accessibility target and its plan (`docs/compliance/accessibility.md`) or the defects themselves
(`audit/registers/known-flaws.md`).

## The short answer

- Logic and single components are well covered, and those tests run in CI.
- Public pages are opened in a real browser in CI, in both themes and at several widths.
- **Pages behind sign-in are not opened by CI at all.** Their browser tests exist and run only when
  somebody starts them with a test account.
- Everything runs in Chromium. Nothing here has been checked in Firefox or Safari by a machine.
- No test compares a picture of a page with an earlier picture. A change of look passes every check
  unless it breaks a rule that is written down in one of them.

## What proves what

| Kind                          | Where                                                                                                                                        | Proves                                                                                                                                                                                                                                                                                                                                                                     | Does not prove                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                          | `*.test.ts` in `apps/web` and `packages/ui`                                                                                                  | A function, store, route handler or text rule gives the right answer                                                                                                                                                                                                                                                                                                       | That a page uses it                                                                                                                            |
| Component                     | `*.test.tsx` in the same places, with Vitest and Testing Library in jsdom                                                                    | A component shows and announces the right thing after a click or a key                                                                                                                                                                                                                                                                                                     | Anything about size, colour, position or scrolling: jsdom draws nothing, and `css: false` in `apps/web/vitest.config.ts` leaves the styles out |
| Source rules written as tests | for example `signed-in-look.test.ts`, `focus-ring-ownership.test.ts` and `theme-contrast.test.ts` in `apps/web/shared/components/__tests__/` | The code follows the look: solid surfaces, one hairline, one blue, one focus ring, enough contrast for each pair of colour tokens. Others hold that every page has a title (`indexed-routes-have-titles.test.ts`) and a target for the skip link (`shell-landmarks.test.ts`), and that the search of Settings finds every setting (`settings-rows-are-searchable.test.ts`) | That the page as a whole looks right                                                                                                           |
| Browser, signed out           | the specs in `apps/web/e2e/` that do not import `qa-capability-harness`                                                                      | Public pages load, fit their width, can be used by keyboard, keep their text readable and answer an unknown address with 404                                                                                                                                                                                                                                               | Anything behind sign-in                                                                                                                        |
| Browser, signed in            | the specs in `apps/web/e2e/` that import `qa-capability-harness`                                                                             | The chat, settings, projects, library, Code, workspace and admin screens work for a real session                                                                                                                                                                                                                                                                           | Nothing until somebody runs them                                                                                                               |
| Public matrix                 | `apps/web/e2e/matrix/`                                                                                                                       | Every public page at eight widths in both themes, on a build of the exact revision                                                                                                                                                                                                                                                                                         | It is started by hand, so not that a given change passed it                                                                                    |
| Guards                        | `scripts/check-*.mjs`, run by `pnpm check:llm-operability` and `pnpm check:web-ui-invariants`                                                | A mistake that was made before cannot come back in the same form                                                                                                                                                                                                                                                                                                           | A new kind of mistake                                                                                                                          |

To see which specs belong to which group: `grep -L qa-capability-harness apps/web/e2e/*.spec.ts` lists
the signed-out ones, `grep -l` the others. `apps/web/__tests__/web-e2e-ci-coverage.test.ts` fails when a
signed-out spec is missing from the list in the workflow.

## What runs in CI and what does not

The jobs are in `.github/workflows/ci.yml`. The job `scope` leaves out what a change cannot affect, and
only `CI complete` is required for a merge.

| Job                       | What it does for the website                                                                                                                                            | When                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `repo-guards`             | The guard chain and `check:web-ui-invariants`                                                                                                                           | Every run                                                                                                                         |
| `js-lint`, `js-typecheck` | Lint and types                                                                                                                                                          | When JavaScript changed                                                                                                           |
| `js-verify`, lane `web`   | All Vitest tests of `apps/web`, split over several machines; `packages/ui` runs in the lane `rest`                                                                      | When the web app or a package it uses changed                                                                                     |
| `web-a11y`                | Builds the app, starts it and runs three things: the axe audit (`pnpm --filter @agiworkforce/web a11y:audit`), the search audit (`seo:audit`) and every signed-out spec | When the web app changed. While the repository is private, only on `main`: `whenPrivate` in `scripts/production-deploy-scope.mjs` |
| `web-renderer-e2e`        | One spec, `chat-rendering-regression.spec.ts`, against the development server: how answers, tables, code and diagrams are drawn                                         | When the web app changed                                                                                                          |

Not in CI:

- **The signed-in browser specs.** They make a session with a secret of the sign-in provider. The job has
  only a stand-in key that leads nowhere, and adding a real one is a decision about credentials, as the
  comment above the step "Run signed-out Web Playwright flows" says.
- **The public matrix.** `.github/workflows/web-public-matrix.yml` starts it by hand, because it is
  thousands of cases.
- **The phone rules for signed-in screens**, `phone-layout-rules.spec.ts`. It needs an account too. It waits until a page no longer says that it is loading, and leaves out pictures of the product on the
  public site (`.s-window`), which are drawn at a scale of their own.
- **Pictures.** `apps/web/e2e/visual/` takes and compares pictures of a fixed set of pages when somebody
  runs it. No job does.
- **Speed.** No job measures loading or drawing times against a limit.

A change that touches only documents starts no `CI` run. The guard chain still runs in
`.github/workflows/repo-operability.yml`.

## Browsers, widths and themes

`apps/web/playwright.config.ts` has one project, `chromium`, with a window of 1920 by 1080. A spec that
cares about width sets its own.

| Set                                                                                           | Widths                                     | Themes                                                               |
| --------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------- |
| App, company and organisation pages (`app-pages`, `company-pages`, `organisation-pages`)      | 320, 390, 768, 1440                        | one for the layout; the axe checks of the first and the last in both |
| Home, web app, pricing, blog, one guide, about, desktop, docs and trust pages (`seo-content`) | 320, 390, 1024, 1440                       | both                                                                 |
| Drawn answers (`chat-rendering-regression`)                                                   | 320, 390, 1024, 1440                       | both                                                                 |
| Sign-in and sign-up (`auth-accessibility`)                                                    | 390, 1366, 1440                            | one                                                                  |
| Public matrix, by hand                                                                        | 320, 360, 390, 768, 1024, 1366, 1440, 1920 | both                                                                 |
| Signed-in overflow, by hand (`qa-05-responsive`)                                              | 320, 375, 768, 820, 1024, 1440             | one                                                                  |
| Signed-in phone rules, by hand (`phone-layout-rules`)                                         | 320, 390, as a touch phone                 | one                                                                  |

The browsers people may use are named in `apps/web/content/support/system-requirements.md`, which also
tells them that only Chromium is tested. Touch is tested as a setting of Chromium, not on a phone.

## Accessibility and contrast

`docs/compliance/accessibility.md` lists every gate, the target and what nobody has checked. In short:

- The axe audit reads the pages named in `apps/web/lib/a11y/audited-routes.json`, in both themes, and stops
  a merge on any violation. The same list is printed on the public page `/accessibility`.
- Further axe checks cover the pages for the apps, for organisations and for sign-in, the header and the support
  messenger.
- Contrast is measured twice: `theme-contrast.test.ts` works out each pair of tokens, and
  `qa-14-public-route-contrast.spec.ts` measures the words as drawn on the public pages it lists. A page
  that is missing in `DEFAULT_ROUTES` of that spec is not measured (see "Gaps").
- `qa-17-authenticated-contrast.spec.ts` does the same behind sign-in, by hand.
- Nobody has recorded a full journey with a keyboard alone or with a screen reader.

Behaviour for keyboard, focus and labels is described in
[responsive-and-accessibility.md](responsive-and-accessibility.md).

## Which page has which test

The entry of each page in the generated lists ([public](../../generated/web-frontend/routes-public.md),
[chat](../../generated/web-frontend/routes-chat.md), [account](../../generated/web-frontend/routes-account.md)) has a line **Tests**: the
test files beside the page, the browser specs with its address that CI runs, and the ones somebody has to start. It is found by the
address in the text of a spec, so it says where to look and not how well the page is covered. In short, for the pages asked about most:

| Page                                 | In CI                                                                                                                  | Started by hand                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Home, Pricing                        | Load, width, keyboard, contrast, search data; for Pricing also the table and the seat field (`pricing-public.spec.ts`) | The public matrix                                                                                                   |
| Chat                                 | How answers are drawn (`chat-rendering-regression.spec.ts`), and the way from sign-in to it                            | About sixty specs, one for each behaviour, from `authenticated-flows.spec.ts` to `chat-permission-question.spec.ts` |
| Projects, Library, Scheduled, Agents | For Agents, that a visitor is sent to sign in; for the others nothing                                                  | For example `project-first-conversation.spec.ts`, `agents-pages.spec.ts`, `phone-layout-rules.spec.ts`              |
| Code                                 | Nothing                                                                                                                | `code-home-short-screen.spec.ts`, `code-github-repository.spec.ts`, `code-menu-digit-shortcuts.spec.ts`             |
| Settings and Billing                 | That a paid button leads a visitor through sign-up and back (`checkout.spec.ts`)                                       | `settings-deep-links.spec.ts`, `qa-04-ui-sweep.spec.ts`, `stripe-test-checkout.spec.ts`                             |
| Workspace and staff consoles         | Nothing                                                                                                                | `workspace-console.spec.ts`, `operator-console.spec.ts`, `admin-refunds.spec.ts`                                    |

What CI does check for the signed-in pages is their parts, with the component tests of `js-verify`.

## Search and words

- `pnpm --filter @agiworkforce/web seo:audit` reads the running site as a search engine that runs no
  JavaScript would: broken links, missing or repeated titles and descriptions, canonical addresses, the
  sitemap and structured data. An error stops the merge.
- `check:i18n-parity` compares the keys of every language in `packages/ui/i18n/locales`. It proves that a
  text exists, not that it is translated well. Only the languages in `SELECTABLE_LANGUAGE_CODES`
  (`packages/ui/i18n/src/languages.ts`) can be chosen.
- `check:raw-error-to-user` keeps the text of an exception off the screen. `check:terminology`,
  `check:product-names` and `check:em-dash` hold names and punctuation.
- `check:qa-coverage` compares the test steps in `docs/qa/` with the screens and controls in the code.

## Guards that hold the look

| Command                                            | Refuses                                                                                                                                                                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:web-ui-invariants`                     | A raw palette colour, black or white written out, faded text, type under the smallest size, a corner, duration, easing or layer that is not a token, a control that shows only under the pointer, a removed focus outline, a second icon family |
| `pnpm check:css-tokens`                            | A custom property that no style sheet defines, a literal colour as its fallback, a colour name for classes that nothing uses, a layer number instead of a layer token on a floating part                                                        |
| `pnpm check:ui-theme-tokens`                       | A token that exists in dark and has no light value                                                                                                                                                                                              |
| `pnpm check:theme-text-colours`                    | A word whose colour was written for one theme only                                                                                                                                                                                              |
| `pnpm --filter @agiworkforce/web check:no-hex-web` | A new colour literal outside the two files that own colours                                                                                                                                                                                     |
| `pnpm check:ui-typography`                         | A text size that is not on the scale                                                                                                                                                                                                            |
| `pnpm check:ui-buttons`                            | A shared control that is under 24 pixels, has no focus ring or no disabled state                                                                                                                                                                |
| `pnpm check:ui-icons`                              | An icon from another source, an icon control without a name, an emoji in place of an icon                                                                                                                                                       |
| `pnpm check:ui-motion`                             | A style sheet whose movement ignores the reduced motion of the system or of Settings                                                                                                                                                            |
| `pnpm check:connector-logos`                       | An address of another company for a logo of an app or a plugin                                                                                                                                                                                  |
| `pnpm check:shortcut-registry`                     | One shortcut claimed twice, or one that nothing answers                                                                                                                                                                                         |
| `pnpm check:web-frontend-docs`                     | A page without a note, or a list in `docs/generated/web-frontend/` that no longer matches the code. Lines about who uses a component or tests a page may be older                                                                               |

Two of them still carry a list of older cases they let pass: `scripts/.web-ui-invariants-baseline.json` and
`apps/web/scripts/.no-hex-baseline.json`. The lists may only shrink. `node scripts/check-web-ui-invariants.mjs --summary` prints how
many cases are left in the code: far fewer than the first list allows, so most of its entries are spent and would let an old mistake back in.

## Run them yourself

Commands and their weight are in `docs/agent-context/commands.json`. The usual ones for a change to a page:

```
bash scripts/dev/light-job.sh pnpm --filter @agiworkforce/web test <file or folder>
pnpm check:web-ui-invariants
pnpm generate:web-frontend-docs
PLAYWRIGHT_REUSE_RUNNING_SERVER=1 bash scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/web test:e2e <spec>
```

`apps/web/e2e/README.md` explains the server a browser test needs, and the settings that keep it away from
production limits. A result worth keeping is recorded with `pnpm evidence:record`.

## Known defects of the frontend

The register holds every open defect with its cause, proof and plan. These are the ones a person sees or
hears on a page. Search the ID in `audit/registers/known-flaws.md` before you report a fault as new, or list
all of them with `grep -n "^| WEB-" audit/registers/known-flaws.md`.

| Area                           | Open defects                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Colour, type and marks         | `WEB-ACCENT-FILL-AS-TEXT-01` accent text on its own tint; `WEB-SETTINGS-SECONDARY-12PX-01` small text in Settings; `UI-AGI-MARK-LIGHT-EDGE-FRINGE-01` dark fringe round the mark; `WEB-CODE-DISABLED-AFFORDANCE-01` and `WEB-CODE-WARNING-CONTROL-HOVER-01` states of controls on Code                                                                                                                                                                                                                                               |
| Accessibility                  | `WEB-STATUS-BADGE-COLOUR-ONLY-01` badges that speak by colour alone; `WEB-FORM-ERROR-SUMMARY-PLACEMENT-01` place of form errors; `WEB-SETTINGS-ENGLISH-TEXT-LANG-01` and `WEB-SIGNIN-ENGLISH-TEXT-LANG-01` English text on pages marked as Spanish, also in the message box and the task form; `WEB-PINNED-MESSAGE-RETRIEVAL-01` an icon hidden from screen readers                                                                                                                                                                  |
| Small and low windows          | `WEB-HOME-SHORT-DRAWER-COMPOSER-OFFSCREEN-01`, `WEB-EMPTY-CHAT-USAGE-LINE-FOLD-01`, `WEB-DRAWER-RECENTS-HIDDEN-01`, `WEB-PLUS-MENU-SHORT-LANDSCAPE-01`, `WEB-CHAT-SIDE-PANELS-NO-ROOM-RULE-01`                                                                                                                                                                                                                                                                                                                                       |
| Things that cover other things | `WEB-STANDALONE-PAGE-NOTICE-OVERLAP-01`, `STAFF-CONSOLE-NOTICE-COVERS-01`                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Chat and its list              | `WEB-COMPOSER-AUTO-COLLISION-01`, `WEB-CHAT-STOP-SHOWS-PREPARING-01`, `WEB-RETRY-REGENERATES-FIRST-MESSAGE-01`, `WEB-CITATION-CHIP-SOURCE-01`, `WEB-SMOOTH-SCROLL-01`, `WEB-CHAT-GROUPING-PERSISTENCE-01`, `WEB-PROJECT-CHAT-ROW-ACTIONS-01`, `WEB-VIEWER-PROJECT-MENU-ACTIONS-01`                                                                                                                                                                                                                                                   |
| Drawn answers                  | `WEB-CHART-AXIS-DROPS-LABEL-01`, `WEB-MINDMAP-CLIPS-RIGHT-01`, `WEB-PROJECT-PDF-PREVIEW-FRAME-BLOCKED-01`; `WEB-STOCK-CARD-LOGO-THIRD-PARTY-01` the stock card asks another company for a logo                                                                                                                                                                                                                                                                                                                                       |
| Asking before an action        | `PKG-DIRECTORY-DISCONNECT-UNCONFIRMED-01` Disconnect without a question                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Plans and settings             | `WEB-UPGRADE-PAGE-COUNTS-01`, `WEB-UPGRADE-PREMIUM-CARD-COPY-01`, `WEB-USAGE-PANE-NO-PERCENT-01`                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Public pages                   | `WEB-PUBLIC-FORM-GET-FALLBACK-01` a form sent before the page is ready; `WEB-MARKETING-ARTIFACT-SCENE-DRIFT-01`, `WEB-POSITIONING-CLI-LOCAL-BYOK-CLAIM-01`, `WEB-PAIR-PAGE-PHONE-INSTRUCTIONS-01` words or pictures that no longer match the product; `WEB-HELP-BREADCRUMB-SLASH-01`; `LEGAL-SECURITY-PAGE-CONNECTOR-ICONS-01` a reason on `/security` that no longer holds; `WEB-PUBLIC-SITE-AUDIT-2026-10-03`, `WEB-PUBLIC-RELEASE-AUDIT-2026-09-14` and `WEB-PUBLIC-COMPARISON-2026-10-04` collect the open items of three audits |
| Languages                      | `WEB-LIBRARY-SIGNIN-COPY-I18N-01`, `WEB-STALE-PRICING-LOCALE-COPY-01`                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Staff and workspace consoles   | `STAFF-CONSOLE-RAW-IDS-01`, `WEB-AUDIT-RAW-KEYS-01`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Tests themselves               | `WEB-INLINE-ARTIFACT-CARD-TESTID-01`, `WEB-LARGE-FILE-PLAYWRIGHT-UNRUN-01`, `WEB-ACCOUNT-LANE-TESTS-UNDER-LOAD-01`                                                                                                                                                                                                                                                                                                                                                                                                                   |

Most rows were found before the new look of the signed-in screens. A row that speaks of a colour, a size or
a place should be looked at again in the running app before somebody works on it.

Differences from other products that are wanted and not built are in `audit/registers/ui-gaps.csv`.

## Gaps

- **The new look has no record in the evidence ledger.** `audit/ledger/verification-records.jsonl` has no
  entry that names the redesign. That a screen was seen is written in the page notes ("Known") of
  `docs/architecture/web-frontend/routes/`, which say what was looked at and not that every state was tried.
- **Signed-in pages depend on people.** A change can break the chat on a phone and pass CI.
- **Some public pages are not in the contrast list.** `DEFAULT_ROUTES` in
  `apps/web/e2e/qa-14-public-route-contrast.spec.ts` is written by hand. On 2026-12-27 it lacked `/web`,
  `/appeal`, `/recover`, `/release-notes`, `/referral-terms`, `/r/welcome`, `/legal/open-source`,
  `/trial/cancel`, the pages of a single article, plugin, gallery item or release, and the shared pages. The
  public matrix covers them when it is run. Compare the list with [routes.md](../../generated/web-frontend/routes.md).
- **Firefox and Safari are never tested**, although the product names them as supported.
- **Loading speed has no limit** that a check would hold.

## Related documents

- [responsive-and-accessibility.md](responsive-and-accessibility.md): how pages change with the width, and the
  keyboard.
- [routes.md](../../generated/web-frontend/routes.md): every page, with how it is known.
- `docs/standards/ui-colour-and-interaction.md` and `docs/standards/public-site-design.md`: the rules that the
  guards above hold.
- `docs/qa/INDEX.md`: the steps for every screen.
