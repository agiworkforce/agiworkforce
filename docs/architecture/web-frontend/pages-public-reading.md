# Public pages: reading, trust and what goes wrong

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

The public pages a person comes to for an answer: documentation, API, help, support, questions, blog, releases,
status, trust, security, every legal document, the forms about rights, and the pages for errors. Families are described
once, with the list of their members and what differs.

The frame, the shared parts and the words Seen, Read and Unverified are explained in [pages-public.md](pages-public.md). This
page does not own the text of a policy or its versions (`docs/compliance/policy-versions.json`), how help articles are written
and checked (`apps/web/content/support/support-claims.json`), or the support messenger itself (`docs/qa/support/messenger.md`).

## The two reading frames

**The manual** (`DocsShell`, styles in `apps/web/features/docs/docs.css`) carries documentation and help articles. At 1440: the list of pages
at the left, the text in the middle, the headings of the page at the right; both sides stay while the text scrolls.

| Part                 | What it does                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List of pages        | Groups with every page, the open one marked (`DocsSidebar`). Below 896 px (56rem) it opens as a drawer from the button "Browse documentation" or "Browse help"                                                            |
| Search of the manual | Command or Control and K, the button in the list, and the search button of the header all open the same dialog here, not the site search (`answerPageSearch`). Arrow keys move through the results, Enter opens the first |
| On this page         | The headings, with the one being read marked (`DocsToc`). Below 1280 px (80rem) it folds into one line with Show and Hide                                                                                                 |
| Copy                 | "Copy page" puts the whole page on the clipboard as Markdown. Documentation pages also have "View as Markdown", the same address with `.md`                                                                               |
| Date                 | "Updated … ago", with the full date on hover (`UpdatedLabel`)                                                                                                                                                             |

**The paper** (`Paper`, `PaperHead`, `PaperBody` in `apps/web/features/site/reading/Paper.tsx`) carries legal documents, the status page and
the forms about rights: a heading, then a sheet with a rail beside it. The rail holds the contents, which mark the clause being
read, and the buttons Print and Copy link. **On a phone** (below 860 px) the contents become one bar of 44 px under the header that names the clause
being read; it opens into the list and closes after a choice or on Escape. Seen on `/terms`. **Printed**, the page is the sheet alone,
without header, footer, rail. Seen.

## Documentation

**`/docs`** (`apps/web/app/docs/page.tsx`): the start of the manual. Pages as cards by section, then how coding agents read it:
every page as Markdown, `/docs/llms.txt` and `/docs/llms-full.txt`. An old address with `?topic=` goes to the page of that topic; an unknown
topic gets "No page covers … yet" with a link to the help search. Seen.

**`/docs/[...slug]`** is a family; the members are the files under `apps/web/content/docs/`, in the order of `sections.json`, plus the API reference.
23 stand in `/sitemap.xml` (its `/docs/` addresses without `/docs/byok-env`).

| Section                    | Members                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| Get started                | One page for each app: web, desktop, mobile, CLI, Chrome, VS Code                                    |
| Models                     | Auto routing                                                                                         |
| Data and privacy           | Where work runs                                                                                      |
| Projects, memory and files | One page                                                                                             |
| Code                       | Cloud sessions, environments, approvals                                                              |
| API                        | OpenAI libraries, errors and limits, and one reference page per group, generated from `openapi.json` |
| Playbooks                  | Prompting, building agents                                                                           |

All look the same: title, one sentence, date, text with linked headings, code blocks with a copy button, tables that scroll by
themselves, and the pages before and after. A reference page lists parameters, body and answers of each endpoint
(`apps/web/features/docs/site/api-reference.ts`). An address that is no member is not found.

**`/docs/byok-env`** stands in the same frame but is written by hand (`apps/web/app/docs/byok-env/page.tsx`): which environment variable a
self-hosted copy reads for each provider, from `SELF_HOSTED_KEY_PROVIDERS`.

**Search** reads `/docs/search-index.json` once and ranks in the browser. States: loading, no page, a count of sections, and "Search is not
loading right now. The links below still work." Seen for a count.

## API

Route `/api-docs` (`apps/web/app/api-docs/page.tsx`, `apps/web/features/site/developers/docs/`). One long page with its own contents that stay
in sight; on a phone they are a row that scrolls sideways and brings the current part in.

1. The base address to copy, the OpenAPI file, and a first example.
2. Two credentials and their scopes.
3. Libraries.
4. Webhooks: events, signature, delivery.
5. Moving here from another API.
6. Planned model retirements.
7. **Every endpoint** with a search by path, word or credential that counts what is left (`EndpointIndex`).

**A language is chosen once**: Python in one example is Python in every example that has it (`CodeChoice`, `CodePanel`). Seen. The endpoints
come from `apps/web/public/openapi.json`, the examples from `apps/web/content/api-docs/code-samples.json`, limits and events from the code that enforces
them.

## Help

**`/help`** (`apps/web/app/help/page.tsx`). A search, every collection with its articles, and three ways on when nothing helps. The search
(`HelpSearch`) waits 250 ms after typing and asks `/api/help/search`. Its answers are all worded: searching, "5 pages match.", "Nothing here covers
that yet. Ask about it: message support.", not answering, did not go through. `?q=` fills the field, `?topic=` goes to the article. Seen for a
match and for none.

**`/help/collections/[id]`**: one topic, its articles, and the other collections beside it, or above it on a phone.

**`/help/[slug]`** is a family. The members are the articles in `apps/web/content/support/`; the page `/help` counts them (54 in 19
collections on 2026-12-27). Beside what every page of the manual has, an article shows its release state, for whom it is, on which apps and on
which plans it holds, and at the end:

- **"Was this article helpful?"** Yes or No counts once; then a comment can be added. Failing says "Could not send your feedback. Try
  again." (`ArticleFeedback`). The buttons are Seen, sending is Read.
- Message support, the support page, the contact page; related articles; the articles before and after.

An article that is about buying is hidden when the page is opened inside the phone app and says so (`HelpUnavailableOnPhone.tsx`). Read.

**`/support`** (`apps/web/app/support/page.tsx`). "Message support" opens the messenger as a panel at the lower right, over the whole window on a phone.
Beside the heading lies the first screen of that messenger, open on the page with its search and common questions
(`SupportPanel`). Then what each plan can count on, and three fields that write a bug report for the visitor's mail app
(`BugDraft`). Seen.

**`/faq`** (`apps/web/app/faq/page.tsx`, `QuestionDesk.tsx`). Four topics as pictures and a field; both narrow the same list, and a line counts
what is left. The answers fold open. Numbers and names in them come from the billing catalog and the release state. Seen.

## Blog and releases

**`/blog`**: the buying guide in large, engineering articles when there are any, the latest announcements, and links elsewhere. **An article** stands
in one column (`Article`), with contents that follow the reading from 1024 px and a line at the top of the window that grows with it. Members:

- `/blog/multi-model-ai-vs-separate-subscriptions`, written as a page of its own. It holds a **sum to fill in** (`SavingsSum`): four fields and the
  difference a month and a year. Seen.
- `/blog/[slug]` for the articles of `apps/web/lib/blog/articles.ts`. All three are drafts, which only a development server shows. So in a release build no
  address of this kind exists today. Read.

**`/release-notes`** (`apps/web/app/release-notes/ReleaseNotesPage.tsx`, `ReleaseLog.tsx`). Releases by month with date, state per app and the lines
sorted by app; a long release folds. **The row of apps filters without a script**, because the browser does it from the markup. Seen: 26 entries,
9 with Mobile. Then what is planned without a date, and every policy change since the archive began. An Atom feed is at `/changelog/feed.xml`, and `/changelog` leads here.
**`/release-notes/[slug]`** is one release; its address is the date. Entries are `RELEASES` in `apps/web/lib/changelog-entries.ts`.

## Status

Route `/status` (`apps/web/app/status/page.tsx`), on the paper frame. The state in large words with a light, when it was checked, and which checks fail;
then a black board with a lamp, a result and an explanation for each check. The page runs the health checks itself on the server and
keeps a result for a short time (`RENDER_CACHE_SECONDS`); one that is too old is called "Stale result", never passed off as current. Below: how the checks work,
what they do not cover, measured service levels, what each part does when something it needs is gone, and how an incident is handled.
Seen with failing checks and with a stale result, because the example has no payments and no models. While it loads it has a screen of
its own (`loading.tsx`, Read).

## Trust and security

**`/trust`** (`apps/web/app/trust/page.tsx`). A ledger of claims in two groups (`ClaimLedger`). Each has a state, a date and a reason that opens. A field
finds claims by word, a key row shows all, in place, in part or not in place, and a line counts; fewer than five results open by themselves. **"Run
this check now"** makes the visitor's browser ask this page for its own headers twice and prints both answers, so the claim about a changing nonce can be seen
(`HeaderCheck`). Then checks to run on one's own machine, the documents behind the claims, and when the page last changed. Seen.

**`/security`** (`apps/web/app/security/page.tsx`). It opens on **three lanes**: Local, own key, Cloud (`BoundaryLanes`). The lane chosen stays marked from the
description down through the table of every kind of data. Then eight chapters with contents that follow, how to report a weakness, and what has not been
done, on black. Below 1024 px only the chosen lane is shown and the contents stand still above the text. Counts and times are read from the code
(`apps/web/lib/legal/published-counts.ts`, `published-cron-schedules.ts`), so a change there changes the page. Seen.

## The legal family

All members stand on the paper frame and are built alike: a heading with one sentence, the date of the text, "Previous versions" when there are
any, numbered clauses, tables of terms (`Terms`), and links on. The date is `POLICY_LAST_UPDATED` in `apps/web/lib/legal-constants.ts`; no page types its own. A
changed text needs a new version, which `check:policy-versions` enforces. What the documents mean is not described here.

| Address                                                     | What differs from the family                                                                                                                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/legal`                                                    | The index: every document with one sentence and its date. No versions                                                                                                                                                                        |
| `/terms`, `/privacy`, `/acceptable-use`, `/dpa`, `/sla`     | None. `/privacy` also has a table of purposes with their legal basis (`BasisTable`)                                                                                                                                                          |
| `/privacy/india`                                            | The notice for India, with its own contact                                                                                                                                                                                                   |
| `/cookies`                                                  | A button that opens the cookie choice                                                                                                                                                                                                        |
| `/subprocessors`, `/supported-countries`, `/model-licenses` | Mostly tables. The model list is made from the catalog                                                                                                                                                                                       |
| `/agent-permissions`                                        | The longest: what asks and what runs, for each app                                                                                                                                                                                           |
| `/data-use`, `/disclaimer`, `/referral-terms`, `/copyright` | None. `/copyright` leads to the report form                                                                                                                                                                                                  |
| `/refund-policy`                                            | Holds the request form (see below)                                                                                                                                                                                                           |
| `/accessibility`                                            | Says what was checked and by which tool                                                                                                                                                                                                      |
| `/mobile/legal`                                             | Privacy and terms of the phone app on one page                                                                                                                                                                                               |
| `/legal/eu-representative`, `/legal/government-requests`    | Short statements                                                                                                                                                                                                                             |
| `/legal/open-source`                                        | Packages by license; opening a group loads the notices. The web build generates the file. Without it the page stops on purpose with the error page. Seen that way in the example, where the build left the step out; the filled page is Read |
| `/legal/archive/[policy]`                                   | The history of one policy: every version, what changed, and whether it was ever published here                                                                                                                                               |
| `/legal/archive/[policy]/[date]`                            | An old text, with a bold sentence that it is not current. Neither archive page is in search engines                                                                                                                                          |

Archives exist for the policies in `apps/web/content/legal/policy-archive/manifest.json`. Seen: every fixed page, one history and two old
versions.

## Forms about rights

| Form                         | What it asks                                                                                                                                                                                                                                                          | What happens                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/privacy/requests`, consent | For a signed-in person every purpose with its state and one button, "Give consent" or "Withdraw consent". A browser that sends Global Privacy Control cannot grant what it refuses. A visitor is told to sign in or to use the form (`ConsentCentre`, `/api/consent`) | "Consent recorded." or "That change was not recorded. Nothing was altered." If the notice changed meanwhile, the page reloads it and asks again |
| `/privacy/requests`, request | Which right, a reply address, details if wanted. Each right brings its own hint (`RightsRequestForm`, `/api/privacy/requests`)                                                                                                                                        | A reference number, and whether the contact was notified. Sending twice after a failure records one request                                     |
| `/copyright/report`          | Kind (copyright, trademark, impersonation), link, name, address, description, three statements, signature. The labels change with the kind, and `?url=` fills the link (`CopyrightNoticeForm`, `/api/copyright-notice`)                                               | A reference number. A link that is not from this site, or is gone, gets its own sentence                                                        |
| `/refund-policy#request`     | For a signed-in customer the payments that can be refunded, a reason, and a question that names the consequence (`RefundRequestForm`, `/api/billing/refund-requests`)                                                                                                 | Refunded, declined, or waiting for a person. Seen: "There is no payment on this account that can still be refunded."                            |

The checks for missing answers are Seen on the first three; sending is Read. `/recover` and `/appeal` belong to
[pages-account.md](pages-account.md#recovery-and-appeal).

## Sitemap page

Route `/sitemap-page` (`PageIndex.tsx`). The fixed pages by section, with a field that dims what does not match, so nothing moves while typing. Seen: 92
pages.

## When something is missing or broken

**Not found** (`apps/web/app/not-found.tsx`, `LostWindow.tsx`). A drawn window whose address bar shows the address that failed. "That page is not here.", a
field that finds a page or asks in the chat, up to three pages close to the address when a word of it matches, and seven fixed links. Every family
page above ends here for an unknown member. Seen, with status 404. The tab says "Page not found".

**A page that failed** (`apps/web/app/error.tsx`, `Trouble.tsx`): the mark, what happened, "Try again", a way home, and a reference for support. No menus,
because this screen has to work when much else does not. If the root itself fails, `global-error.tsx` draws the same with its own styles and fonts.
Seen for a page (`/legal/open-source` in the example), Read for the root.

**One-purpose pages** (`EntryPage`):

| Route                 | Says                                                                                                                                                                                                                           | Known                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `/offline`            | "You're offline." or "You're back online.", as the browser reports it, with a line between a computer and our mark that is whole or broken; Retry; a hint on hotel networks                                                    | Both Seen, by switching the network off       |
| `/maintenance`        | "No maintenance is scheduled.", or what is planned or running with its hours on a line of time. The schedule is `readMaintenanceSchedule` in `apps/web/lib/server/service-notices.ts`                                          | None planned: Seen. Planned and running: Read |
| `/region-unavailable` | That the service refuses the region, and where it is offered. `apps/web/proxy.ts` leads refused visitors here; legal pages and the ways to stop a payment stay open to them (`EXIT_ROUTES` in `apps/web/lib/region-access.ts`) | The page Seen, the refusal Read               |

Access denied, failed payments, expired sessions and invitations are in [pages-account.md](pages-account.md#pages-that-stop-or-send-back).

## Known limits

- **`/security` gives a reason that no longer holds.** It names the icons of connectors among the pictures that may come from any address; they come from our own server now. The words
  change with the next dated version of the page (`LEGAL-SECURITY-PAGE-CONNECTOR-ICONS-01`). Read.
- **The sitemap page calls itself complete and is not.** Its description says "Every public page of this site in one list"; it holds 92 fixed
  pages while `/sitemap.xml` has 215 addresses. Help articles, collections, documentation pages and releases are left out. Seen.
- **One document has several names.** Data processing addendum on its page and "agreement" in the legal index; Model licenses and "Model licences"; Trust
  center, "Trust centre" and "Trust posture". Seen.
- **The accessibility target differs.** `/accessibility` and the audit tool aim at WCAG 2.1 AA, the design standard of the site asks for 2.2 AA. Read.

## Related documents

- [pages-public.md](pages-public.md) and [pages-public-product.md](pages-public-product.md): the other public pages.
- [documentation.md](../../standards/documentation.md): how the documentation pages are kept true.
- `docs/qa/public/legal.md`, `docs/qa/public/requests-and-reports.md`, `docs/qa/public/help-blog-and-library.md`,
  `docs/qa/public/trust-and-security.md`, `docs/qa/messages/error-pages-and-dialogs.md`: the steps to test these pages.
