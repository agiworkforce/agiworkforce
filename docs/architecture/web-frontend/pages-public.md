# Public pages: the front of the site

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

What a visitor without an account sees, page by page: what a page is for, its sections in order, what can be
done on it and what then happens, what moves, what changes on a phone, and where its words and numbers come
from. This file holds the shared frame, the parts many pages use, and the pages that sell, compare and
introduce the company. Two more files hold the rest:

- [pages-public-product.md](pages-public-product.md): the feature pages, the app pages, keys and local
  models, integrations, plugins, skills and the gallery.
- [pages-public-reading.md](pages-public-reading.md): documentation, API, help, support, blog, releases,
  status, trust, security, the legal family, the public forms and the pages for errors.

This page does not own the rules of the look ([public-site-design.md](../../standards/public-site-design.md)),
the header, footer and site search ([information-architecture.md](information-architecture.md#the-public-site)),
the values ([design-system.md](design-system.md)), addresses, titles and structured data
([seo.md](../../marketing/seo.md)), or the test of every control (`docs/qa/public/`, one row per control).

## How a statement is known

**Seen**: looked at on 2026-12-27 in the example build at 1440 and 390 px wide, dark, twelve pages also light.
All 215 addresses of `/sitemap.xml` and 30 more were opened at both widths: none scrolls sideways, and none threw a
script error. **Read**: from the code only. **Unverified**: neither, with what would settle it.

The example build cannot show everything:

- Its identity stand-in answers "signed in" to every question the server asks. The header and Pricing go by the
  browser and showed a visitor; `/skills`, `/connectors` and `/apps` sent the browser on to Settings, so their
  visitor pages are Read.
- Payments, the release channel and the MCP directory have no data there. That is why the checkout is Unverified, and
  why the "not published" and "still being built" states are Seen.

## The frame every page stands in

`SitePage` (`apps/web/features/site/components/SitePage.tsx`) draws, from top to bottom: squared paper, the
floating header, the page, the contact band, the company name at full width, and the footer.

| Part          | What it does                                                                                                             | Off when                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Squared paper | Faint squares of 40 px behind the first screen. The ones under a mouse light up and fade (`Squares`)                     | No mouse, or reduced motion: paper only                                          |
| Header        | A white or black bar of 56 px, 12 px from the top, that stays while scrolling. Seen: 1224 px wide at 1440, 370 px at 390 | The page is opened inside the phone app                                          |
| Contact band  | One line, one sentence and an email field on black (`ContactBand`, `ContactField`)                                       | `/contact`, `/contact-sales`, `/waitlist`, the not-found page, one-purpose pages |
| Great name    | The company name, fading into the footer (`GreatName`). Decoration only                                                  | One-purpose pages                                                                |
| Footer        | Five columns of links and the legal line. Two columns at 390                                                             | One-purpose pages keep the legal line alone (`condensed`)                        |

Four frames build on it or stand beside it:

| Frame                                                           | For                                                 | Differs by                                                                              |
| --------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Paper` (`apps/web/features/site/reading/Paper.tsx`)            | Legal documents, status, forms about rights         | Contents beside a white sheet, with Print and Copy link                                 |
| `DocsShell` (`apps/web/features/docs/components/DocsShell.tsx`) | Documentation and help articles                     | The list of pages at the left, the headings at the right, its own search                |
| `Article` (`apps/web/features/site/company/Article.tsx`)        | Blog articles                                       | One column to read, contents beside it, a line at the top that grows with the reading   |
| `EntryPage` (`apps/web/features/site/entry/EntryPage.tsx`)      | One-purpose pages such as offline and access denied | No menus, no contact band: the mark, the theme button, one statement and the legal line |

**Inside the phone app** some of these pages open with `?from=mobile`. `EmbeddedPageProvider`
(`apps/web/shared/components/layout/EmbeddedPage.tsx`) then takes away the header, the contact band and the
footer columns, and links that would leave the allowed pages become plain text. Seen on `/terms?from=mobile`.

**The cookie notice** (`apps/web/shared/components/CookieConsent.tsx`) comes up about a second after the first visit,
as a card at the foot of the window: "Necessary only", "Allow analytics", a button for the details, and a close
button that means necessary only. The page gets the height of the card as extra room, so nothing is hidden for
good. The footer reopens the choice. Seen.

**The support button** at the lower right stands only on `/help`, `/support`, `/contact` and what lies under
them (`SUPPORT_WIDGET_ROUTE_PREFIXES` in `apps/web/features/support/lib/route-visibility.ts`). Seen on those three and
not on `/pricing`, `/status` and `/docs`.

## Parts that many pages share

| Part                  | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The window            | A coded copy of the product, never a picture: `WebAppPreview`, `DesktopAppPreview`, `TerminalAppPreview`, `EditorAppPreview`, `PhoneAppPreview`, `ChromeAppPreview` in `AppPreviews.tsx`, and the scenes in `ScenePreviews.tsx` and `WorkScenePreviews.tsx` (`apps/web/features/marketing/components/app-preview/`). In a box narrower than 34rem it is laid out again at phone width and drops its side list (`window.css`)                             |
| The working box       | A message box whose send button opens the chat with those words: `Ask` in `apps/web/features/site/features/Kit.tsx`, `FirstMessage`, Quick Ask on `/desktop`. It is a plain form to `/chat?starterPrompt=`, so it works before scripts run. Seen: the words arrive in the message box and are not sent. A visitor is asked to sign in first and the address keeps the words, unless the guest chat is switched on. Read (`apps/web/app/chat/layout.tsx`) |
| The box               | A piece of the interface that fades into the floor, then its name and one sentence. The whole box is the link (`Box`)                                                                                                                                                                                                                                                                                                                                    |
| The key row           | Two to seven choices on one track (`.s-seg`): radio buttons, tabs or pressed buttons, depending on what they change. Too long for a phone, it scrolls sideways by itself                                                                                                                                                                                                                                                                                 |
| The copy line         | A command; the whole line is the button and says "Copied" for 1.6 seconds. Where the browser refuses, the text is selected instead and the line says so (`CopyLine`, `useCopy`)                                                                                                                                                                                                                                                                          |
| The fold              | A question that opens in place, a native `details` (`Fold`)                                                                                                                                                                                                                                                                                                                                                                                              |
| The Enterprise dialog | "Discuss Enterprise access" on `/desktop`, `/mobile`, `/cli` and `/vscode-extension` opens a dialog with an email field and consent (`WaitlistTrigger`, `WaitlistDialog` in `apps/web/features/marketing/components/`). Without the provider around it, it is a link to `/waitlist`                                                                                                                                                                      |

**The email field** (contact band, `/contact`, `/contact-sales`) works in three steps. The consent boxes stay folded
and out of reach until something is typed. Sending without an address says "Enter a valid email address.", sending without
the first box says "Tick the first box so we can write back.", and the caret goes to the fault. Then the address goes to
`/api/waitlist/public` (`apps/web/lib/services/waitlistServiceClient.ts`) and the field is replaced by a thank-you with
the address. The three messages are Seen; a real submission is Unverified here, because it would write to the
example's database.

**Motion.** Only the first screen arrives: a rise of 28 px over 720 ms, each part 70 ms after the one before
(`.s-arrive`), and headings in lines that unmask (`.s-arrive-line`). Between pages the old one leaves in 160 ms and
the new one comes in over 420 ms, the header holds still, and a window marked `shared` turns into the next page's window
(`apps/web/features/site/styles/motion.css`). With reduced motion everything stands in its end state.

## Which page is described where

The full list with purpose, actions and needs of each route is generated:
[routes.md](../../generated/web-frontend/routes.md).

| Pages                                                                                                                                                                                                                                                                                                          | Here or there                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `/`, `/pricing`, `/get-started`, `/download`, `/ai-models`, `/ai-models/cost-calculator`, `/compare`, `/compare/[slug]`, `/use-cases`, `/use-cases/[slug]`, `/teams`, `/enterprise`, `/contact-sales`, `/waitlist`, `/about`, `/founder`, `/press`, `/partners`, `/careers`, `/contact`, `/customers`, `/beta` | Below                                              |
| `/features` and its ten pages, `/agi-work`, `/web`, `/desktop`, `/mobile`, `/chrome-extension`, `/cli`, `/vscode-extension`, `/agi-code`, `/byok`, `/local`, `/providers`, `/integrations`, `/connectors` and the MCP directory, `/plugins`, `/skills`, `/apps`, `/gallery`                                    | [pages-public-product.md](pages-public-product.md) |
| `/docs`, `/api-docs`, `/help`, `/support`, `/faq`, `/blog`, `/release-notes`, `/status`, `/trust`, `/security`, every legal page, `/privacy/requests`, `/copyright/report`, `/sitemap-page`, `/offline`, `/maintenance`, `/region-unavailable`, not found and failed                                           | [pages-public-reading.md](pages-public-reading.md) |
| `/recover`, `/appeal`, `/403`, `/payment-failure`, `/r/welcome`, sign-in and sign-up                                                                                                                                                                                                                           | [pages-account.md](pages-account.md)               |

## Home

Route `/`, `MarketingLanding` in `apps/web/features/marketing/components/MarketingLanding.tsx`, parts in
`apps/web/features/site/home/`. Its job is to say what the product is, let a visitor touch it, and lead to a
free start. A browser with a session cookie never sees it: `apps/web/proxy.ts` shows the chat at the same address.
Seen, except the last sentence (Read).

1. **The promise** (`HomeHero`): a heading in two sizes (100 px and under half of it), one sentence, "Try it free" and
   "See plans", and one line on which apps are released.
2. **The live window** (`LiveWindow`): the chat on a sheet of coloured paper. About two seconds after arrival the model menu
   steps by itself through four choices, from Auto to the first model of each plan group, and stops for good as soon as someone
   touches it. Choosing a model shows its limits, price and plans under the window. The round button shows an
   example answer and always returns to Auto, so no named model is credited with a text it did not write. "Ask
   again" starts over.
3. **The strip of makers** (`ModelRibbon`): a strip of paper laid across the page, pulled sideways by the scroll.
4. **What you can do with it** (`HomeStory`): six steps, from chat to memory, each with a link to its page.
   From 1000 px wide and 620 px high the window is held still while the page scrolls, and a line wipes from one part to the
   next. Without scroll timelines, on a narrow window or with reduced motion, it is a list of six windows.
5. **Pick a model** on black (`ModelIndex`): every model name as one running line. Pointing previews a model, choosing keeps
   it: context window with a bar, price in and out, what it reads, and the plans that include it.
6. **One account** (`SurfaceStage`): six tabs for the six apps. The window changes its shape with the choice; apps
   that are not released carry their state in the tab. Arrow keys, Home and End move between the tabs.
7. **Where your work runs** (`RouteBench`): Cloud, Your own key, Local. The terminal, one sentence, a receipt of four rows
   and the link below change together.
8. **You decide what it may do** with four boxes: `CodeBox`, `AppsBox`, `ServersBox`, `ApiBox`.
9. **Plans** (`HomePlans`): four cards with the words of the pricing page, then three links.
10. **Questions** (`HomeQuestions`): six folds, the first one open. **Latest releases** (`HomeReleases`): three rows.

**On a phone** the page is one column: the story becomes six windows under each other, the boxes and plans stack, and the
strip of makers lies at a smaller angle. The model menu of the live window opens inside the window.

**Words and numbers.** Models come from `publicModelGroups` in `apps/web/lib/models/public-models.ts`, plan cards from
`HOME_PLANS` (`plan-cards.ts`, the same sentences as Pricing), release states from `apps/web/lib/surface-status.ts`,
the receipt from `ROUTE_ROWS`, releases from `apps/web/lib/changelog-entries.ts`. The headings and questions are written
in `MarketingLanding.tsx`.

## Pricing

Route `/pricing` (`apps/web/app/pricing/page.tsx`, parts in `apps/web/features/site/pricing/`). The one page of this file
that also serves customers, so its buttons depend on who looks. How a price is formed and charged is owned by
[billing-and-pricing.md](../billing-and-pricing.md).

1. **Heading and switch.** "Individual" or "Team & Enterprise" on one key row. Notices stand under it: checkout closed, account
   check failed with a button to check again, last payment failed.
2. **The offer.** Individual: four columns with price, one sentence, a button and the main features; the last card carries a
   footnote on its usage. Team & Enterprise: a Team card with two kinds of seats, two number fields, the total and a button,
   and an Enterprise card that leads to sales.
3. **What the price covers**: the usage explainer, the note on taxes with the refund policy, and how paid plans open.
4. **Compare plans** (`PlanComparisonTable`): six groups of rows. The names, prices and a second set of buttons stay at the top while the
   table scrolls. Each question runs across its row and the answers stand below it, under the cards above.
5. **Questions**: five answers in full, no folds.

**What the button of a plan does** (`renderPlanAction`, `handleUpgrade`):

| Who looks                                            | Button                                                                                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A visitor                                            | "Get …". It leads to sign-up and back to Pricing, for Team with the number of seats in the address. Seen: `/signup?redirectTo=%2Fpricing` |
| The account is still being checked                   | A dead button that says so                                                                                                                |
| Signed in, no paid plan, upgrades open               | The checkout. Unverified: the example has no payments                                                                                     |
| Signed in, upgrades not open to the account          | A waitlist button, then a dialog that also takes an access code. Read                                                                     |
| The plan held                                        | "Current plan", dead                                                                                                                      |
| A higher plan                                        | `/upgrade/<plan>`, where the change is confirmed. For seats, a confirmation dialog. Read                                                  |
| A lower plan                                         | A dialog that plans the change for the end of the period, or Manage billing. Read                                                         |
| Plan bought in an app store or owned by someone else | A link to the place that can change it (`billingOwnerPlanActionHref`). Read                                                               |
| Last payment failed                                  | "Update payment", to Billing. Read                                                                                                        |

**The buttons at the head of the table** say the same words and are links of their own (`comparisonAction`): Free to sign-in, a paid plan to
`/upgrade/<plan>`, Team up to its card, Enterprise to sales. For a visitor "Get …" there leads to sign-in and then to the order, not to sign-up and back to
Pricing as on the card. They are absent while the account is checked, while a payment is overdue or checkout is closed, and for every plan that is not an upgrade. Seen as a visitor.

**Following one plan.** From 768 px, pointing at a column or moving the focus into it tints that plan from the card down to the
last row, and the answers that differ from the plan before it turn bold and blue-marked. Seen: weight 440 becomes 640.

**The address can choose.** `#pricing-team-title` opens Team & Enterprise and `?seats=` fills the seat field. Seen with 7.

**On a phone** (below 768 px) the four cards become one: a row of four buttons with name and price picks the plan, and the
comparison is a list for the picked plan with its button (`PlanComparisonList`). There the differing answers are always bold.

**States.** Prices show in dollars first and change to the local currency when the billing service answers
(`useLocalizedPricing`). The switch between monthly and yearly Team billing appears only when a yearly price is ready; in
the example it is absent. With checkout closed the notice is Seen: "Checkout is temporarily unavailable."

**Known limits.**

- The sentence above the table says "Answers in bold differ from the plan before it", but on a wide window nothing is bold
  until a pointer or the focus is on a column. On a touch tablet from 768 px that never happens by itself. Seen.

## Get started

Route `/get-started` (`apps/web/app/get-started/page.tsx`, `StartSections.tsx`, `FirstMessage.tsx`). Three steps in three
columns, and the last one can be done on the spot: a message box with three examples that fill it. Enter sends, Shift and
Enter starts a new line. Seen.

Then the window an answer arrives in, the list of the six apps with their state and one button each, a terminal split into
three panes (local model, own key, cloud) whose commands are copy lines, with the meaning of each way under its pane, and two
links on. Below 900 px everything is one column. States come from `SURFACE_STATUS`.

## Download

Route `/download` (`apps/web/app/download/page.tsx`, `DownloadSurfaces.tsx`, `AppBoard.tsx`). The page changes with what is
published:

- **No Mac installer published** (Seen): the heading leads with the browser, "Open AGI Chat" and "Get notified about the apps".
- **An installer is published** (Read): the heading becomes AGI Desktop for Mac, names the processor the browser reports and
  offers the other one, and steps for the install appear.

Under the heading stands the board: six rows, one open at a time, each with its state and a button; the window beside the list
is the app that is open. `#desktop-downloads` and `#cli-downloads` open their row and bring it under the header. At the end an
email field for the apps that are not out, with consent.

**When the release check fails** the row says "We could not check for a Desktop release." and offers "Retry release check". Seen,
because the example has no release channel: the desktop route answered 503 and the CLI route 404 ("not published").
The checks are `use-desktop-release.ts` and `use-cli-release.ts`; the Mac file goes through `/api/download`.

**On a phone** (below 1000 px) the window stands under the list.

## AI models and the calculator

**`/ai-models`** (`apps/web/app/ai-models/page.tsx`, `ModelTable.tsx`). A heading with the count of models and developers, the
developers as chips, then one table per plan group: context window, inputs, price in and out. A dark rule under each row is as
long as its output price, all rows to one scale. **Choosing a model makes it the measure**: every other price also reads as a
multiple of it, and a line at the top says "Prices against …" with "Clear". Seen. The line and the column names stay at the
top while scrolling. Below: how to read the list, with the date of the catalog. Below 1040 px a row becomes a block whose
values carry their names.

**`/ai-models/cost-calculator`** (`CostCalculator.tsx`). Four fields (input, output, requests, share served from cache) and
three examples that fill them. The list beside them ranks every model by monthly cost at once, with the price of the Premium
plan as a line among them; rows travel to their new places when the order changes. Values above the limit of a field are cut back when it
is left. A model whose context window is too small moves to the end with "Prompt is too long for this model", and if no model
fits the answer says so. Seen. Nothing is sent: the sum is `monthlyApiCost`, in the browser. Below 1000 px the answer moves
above the fields and stays in sight. Then: how the cost is worked out and what it leaves out, and when a plan or a key is
the better choice.

Both read the model catalog; a model added or repriced there changes them without an edit.

## Compare

**`/compare`** (`apps/web/app/compare/page.tsx`, `CompareMatrix.tsx`). One question to a row, one app to a column, no cell
marked as better. A key row leaves either every app or one beside ours, wide enough to read. Below: which kind of app fits,
as four boxes, and how the facts were gathered. Below 900 px each question becomes a block with the apps under each other.

**`/compare/[slug]`** is a family of four, all built the same (`apps/web/app/compare/[slug]/page.tsx`): the answer first, who wrote it
and when the facts were read, the table with the questions in the middle, our window, reasons to pick each side, questions, sources.
**The reasons can be ticked** (`FitBalance`): a beam leans to the side with more marks and a line counts them. It starts level and
nothing is stored. Seen. Below 860 px a question stands above its two answers and the names of the two apps stay at the top.

| Address               | The other app |
| --------------------- | ------------- |
| `/compare/chatgpt`    | ChatGPT       |
| `/compare/claude`     | Claude        |
| `/compare/typingmind` | TypingMind    |
| `/compare/open-webui` | Open WebUI    |

Facts, dates, sources and questions are `COMPARISONS` in `apps/web/lib/comparisons/comparisons.ts`; what we say about
ourselves is `OUR_PRODUCT` there, built from the billing catalog.

## Use cases

**`/use-cases`** (`UseCases.tsx`, `UseCaseRail.tsx`): four windows on a rail. It moves by hand, by the arrows, or by the name of a
team; nothing moves by itself. Then what the four share, and what every team can do without paying.

**`/use-cases/[slug]`** (`UseCaseBrief.tsx`) is a family of four that open differently, because each job starts from another thing.
Seen on all four:

| Address        | Opens with                          | `data-opening` |
| -------------- | ----------------------------------- | -------------- |
| `startups`     | A command to copy, on black         | `terminal`     |
| `sales-teams`  | A question to send to the chat      | `question`     |
| `it-providers` | A command to copy, as a runbook     | `runbook`      |
| `consulting`   | A message to send, beside a project | `project`      |

After the opening all four have the same parts: a window, three boxes with evidence (`Evidence.tsx`), a list of facts, and
two ways on. The text is `USE_CASE_CONTENT` in
`apps/web/features/marketing/components/pages/business/use-cases-content.ts`.

## Teams and Enterprise

**`/teams`** (`apps/web/app/teams/page.tsx`, parts in `apps/web/features/site/organisations/`).

1. Heading beside a **seat counter** (`SeatOrder`): two kinds of seats with minus, a field and plus, and the monthly total whose
   digits roll. The button carries the number to `/pricing?seats=…#pricing-team-title`. Seen.
2. **Seats, roles and invitations**: the members page of the console, working. An invitation made there takes a seat in the drawing
   above it and can be revoked. At most three fit. Nothing is sent, and the page says so.
3. **What a team gets**: five boxes.
4. **How to start.**
5. **What the console controls**: every control with one of three states, so that "recorded" is never read as "enforced".

**`/enterprise`** (`apps/web/app/enterprise/page.tsx`).

1. Heading in two sizes, "Contact sales" and the trust ledger, then what the contract covers, with the date it was reviewed.
2. **Identity**: three sentences beside a console; the one under the pointer or the focus lights its control in the window
   (`LitConsole`).
3. **Policy and retention**: the policy page of the console with three switches and two lists. Beside it a list says what each
   setting means for a member, and "Send these settings to sales" writes an email with them. Seen.
4. **Audit** on black: an example trail with two filters, and an export shown three ways (fields, lines, the answer of a query).
   "Save these two rows" saves a small file made in the browser.
5. Two ways to evaluate, the compliance posture row by row, and what the contract says.

On a phone the console windows drop their side list and use the full width. The states of single sign-on come from
`enterpriseSsoAvailabilityNote`; the rows about certificates are written in the page and must agree with `/trust`.

**`/contact-sales`** (`SalesLetter.tsx`). An email field, a table of where each kind of account starts, and three groups of
questions that write an email beside them while they are answered. "Open in your email app" or "Copy the message"; the page says
that nothing is sent from it. Seen.

**`/waitlist`** (`ContractList`, `OpenWays` in `ListSections.tsx`): the same request as a short letter with a consent form, then the
ways that are open without it. Kept out of search engines. The form is `PublicWaitlistForm`.

## The company

| Page         | Sections in order                                                                                                                                                              | What can be done                                                                                                                                                                                                         | Source                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `/about`     | Our mark among the logos of the model makers (`MakerBoard`); what the name means, with four app boxes; three rules on black; a sentence by the founder; latest releases; facts | Follow links                                                                                                                                                                                                             | `apps/web/lib/legal-constants.ts`, release notes, catalog counts |
| `/founder`   | A letter, the conviction, how to write; facts in the margin that stay while reading                                                                                            | Choose a topic; the button opens an email with that subject (`WriteTo`)                                                                                                                                                  | `FOUNDER_NAME`, `FOUNDER_ROLE` in the same file                  |
| `/press`     | Heading beside the description in two lengths; logo files on three grounds; product and company facts; what is not claimed, on black; contact                                  | Choose Short or Long and copy the one shown (`Boilerplate`); download two sizes of the mark and the social card                                                                                                          | `CATALOG_SCOPES`, `SURFACE_STATUS`                               |
| `/partners`  | Says there is no program; two things to build now, two being explored; what is not offered, on black; the application                                                          | Fill the application. A link from "Tell us about yours" arrives with its choice made. Empty fields are named in one sentence, a short message asks for more. The answer is a reference number (`PartnerApplicationForm`) | `PARTNER_APPLICATION_KINDS` in the cloud contracts               |
| `/careers`   | Says there are no open roles; a posting with facts; three ways to stay in touch                                                                                                | Write a message that opens in the mail app (`TellUs`)                                                                                                                                                                    | Three latest releases                                            |
| `/contact`   | A mail draft beside the address; an email field; response times by plan                                                                                                        | A row of set subjects fills the subject line; "Open email draft" opens the mail app and the form says so. Nothing typed is sent or stored (`ContactDraft`)                                                               | `CONTACT_SUBJECTS`, `SUPPORT_ROWS`                               |
| `/customers` | An empty wall of names; a terminal; three worked examples, each with what the product does not do; the rule on names                                                           | Write a company name into the one open place; it stays in the browser, and the button opens an email that carries it (`NameWall`). Kept out of search engines                                                            | `apps/web/app/customers/page.tsx`                                |
| `/beta`      | One heading and a form                                                                                                                                                         | Name, email, kind of work and at least one app are required, each with its own message. A second application with the same address updates the first (`BetaApplicationForm`, `/api/beta/apply`)                          | The form itself                                                  |

All Seen. Sending the two applications is Unverified, because it would write to the example's database. On a phone each becomes
one column: the margin of the letter, the draft and the forms move under their headings, and the logos on `/about` are placed again on a
smaller grid. On a wide window `/founder`, `/partners`, `/beta` and the examples on `/customers` keep one side in sight while the
other scrolls.

## Known limits

- **Two kinds of message box.** On `/get-started`, `/desktop` and the not-found page Enter sends. In the message boxes of the
  feature pages and two use cases (`Ask`) Enter starts a new line and only the button sends. Seen.
- **The Enterprise dialog is the last public part in the old look.** `WaitlistDialog` is drawn with the
  `[data-design='agi']` styles and the face of the app, while the design standard says those styles serve no public page. Seen:
  480 px wide, corners of 16 px, the app's own font.
- **`/contact` says there is no Discord, `/beta` asks for a Discord handle.** Seen.
- **The site search and the sitemap page know the fixed pages only.** Help articles, documentation pages and releases are not in
  them; each has its own search or list.
- **The first letter of an email needs a mail app.** Contact, sales, careers, press, founder and the bug report end in a
  `mailto:` address. On a computer without a mail app nothing opens; the pages name the address beside the button.

More that touches these pages is in [design-system.md](design-system.md#where-the-product-leaves-its-own-system).

## When you change a page

1. Change the words where they live: the page file for its own sentences, the catalog, `surface-status.ts` or the billing copy for
   everything that is a fact. A number typed into a page is a defect.
2. Follow [public-site-design.md](../../standards/public-site-design.md) and look at the page while scrolling, at 1440, 768 and 390,
   in both themes.
3. Update the test steps in `docs/qa/public/` and the note of the route in
   `docs/architecture/web-frontend/routes/public.json`, then run `pnpm generate:web-frontend-docs`.
4. A new page needs a row in `PUBLIC_PAGES` (`apps/web/lib/seo/public-pages.ts`), or it stays out of the sitemap, the search and
   `/llms.txt`.

## Related documents

- [information-architecture.md](information-architecture.md): menus, footer, search, ways between areas.
- [public-site-design.md](../../standards/public-site-design.md): the rules these pages follow.
- [product-copy.md](../../standards/product-copy.md): the words.
- [seo.md](../../marketing/seo.md): titles, addresses, structured data.
- `docs/qa/public/`: every control, step by step.
