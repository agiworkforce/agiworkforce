# Search and AI-search plan

Status: Current
Owner: Web (technical SEO) with product marketing
Last updated: 2026-12-12

The standing practice for how the public site is found in search engines and cited by AI answer
engines: the technical rules the code enforces, the topic clusters and page plan, and the first
eight weeks of editorial work. It holds plans and rules. Dated observations (rankings, AI answers,
crawl results) live in `audit/live-check/seo-ai-visibility.md` and `audit/baselines/`; what has
been seen working lives in `audit/ledger/verification-records.jsonl`. The claims gate in
[README.md](README.md) applies to every page below.

Evidence tags: **code** (file and line or symbol), **runtime** (ledger id or dated audit),
**source** (URL, read 2026-12-05), **inferred**, **unknown**.

## Technical rules the code owns

| Concern                                                                                | Owner                                                                                                   | State                                                                                      |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Site URL, share image, crawl exclusions                                                | `apps/web/lib/seo/site.ts`                                                                              | code                                                                                       |
| Page title, description, canonical, Open Graph, X card                                 | `buildMetadata` in `apps/web/lib/seo/metadata.ts`                                                       | code; 108 call sites in `apps/web` (inferred from a source scan, 2026-12-05)               |
| JSON-LD (Organization, WebSite, SoftwareApplication, Article, BreadcrumbList, FAQPage) | `apps/web/lib/seo/structured-data.ts`, rendered by `shared/components/seo/JsonLd.tsx` from layouts only | code; `app/__tests__/page-structured-data-hydration.test.ts` forbids JSON-LD in `page.tsx` |
| robots.txt                                                                             | `apps/web/app/robots.ts`                                                                                | code                                                                                       |
| sitemap.xml                                                                            | `apps/web/app/sitemap.ts`                                                                               | code                                                                                       |
| HTML sitemap                                                                           | `apps/web/app/sitemap-page/page.tsx`                                                                    | code                                                                                       |
| Docs for agents                                                                        | `/docs/llms.txt` and `/docs/llms-full.txt` (`app/docs/llms.txt/route.ts`)                               | code                                                                                       |
| Share image                                                                            | `/api/og` (`app/api/og/route.tsx`), one card for every page                                             | code                                                                                       |

Rules 1 to 7, each enforced by a test in `apps/web/app/__tests__/seo.test.ts` or
`apps/web/app/sitemap-page/__tests__/public-sitemaps.test.ts`:

1. Every public page sets its own canonical through `buildMetadata`. The root layout's canonical is
   `/`, so a page that skips it declares itself a copy of the home page (code,
   `apps/web/app/layout.tsx` `alternates`).
2. robots.txt blocks the signed-in product (`PRODUCT_ROUTE_PREFIXES`, which the proxy sends a
   signed-out visitor away from) and the sign-in flow behind its entry pages (`AUTH_ROUTE_PREFIXES`
   that are not in `SIGN_IN_ENTRY_ROUTES`), all from
   `packages/contracts/types/src/product-routes.ts`. Sign-in entry pages such as `/login` and
   `/signup` stay crawlable and carry noindex or redirect to a page that does: a crawler reads
   noindex only on a page it may fetch, and a blocked page linked from every marketing page can
   still appear in results (source,
   https://developers.google.com/search/docs/crawling-indexing/block-indexing). Each blocked
   prefix is written at its segment boundary (`/open$`, `/open?`, `/open/`) so `/openapi.json`
   stays crawlable. Matching follows Google's rules: longest path wins, allow wins a tie (source,
   https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt).
3. No sitemap address may be blocked by robots.txt for any crawler we allow, redirect, serve no
   page or ask not to be indexed.
4. Pages opened from a link with a token or device code (`/invite`, `/slack/link`,
   `/connect/[device]`, `/github/connect`, `/share/*`, `/shared-artifact/*`) are `noindex,
nofollow`.
5. Structured data states only what code owns: released surfaces from
   `apps/web/lib/surface-status.ts`, no offers, ratings, reviews, social profiles or site search.
6. Dates: only owned update dates (help, docs, blog). No invented publication dates.
7. AI crawlers, training crawlers included, are allowed on public pages and named in robots.ts;
   CCBot is refused. Changing that list is a founder decision (the crawler policy in
   `audit/live-check/seo-ai-visibility.md`).

Guidance with no test: no special file or markup is needed for Google's AI Overviews and AI Mode.
A page must be indexed and eligible for a snippet, and Google Search ignores llms.txt (source,
https://developers.google.com/search/docs/appearance/ai-features). Eligibility is also governed by a
Search Console generative AI setting and by `nosnippet`, `max-snippet`, `data-nosnippet` and
`noindex` (source, https://developers.google.com/search/docs/fundamentals/gen-ai-controls). We set
none of the three snippet controls in `apps/web` (inferred from a source scan, 2026-12-05).
`noindex` is set on purpose on the pages in rules 2 and 4 and on `/customers`
(`apps/web/app/customers/page.tsx:29`), which keeps them out of AI features too.

Production on 2026-12-05 did not serve rule 2 or rule 4. Its robots.txt carries bare prefixes
(`Disallow: /chat`, `/code`, `/auth/`) with no segment-boundary rules, and `/invite` carries
`index, follow` (runtime, public fetch that day). The fix is commit f8fbf56184 (robots segment
boundaries, noindex on token pages, sitemap limited to public pages), which is on this branch and
not on `origin/main`. Production served a 211-URL sitemap.xml that day. Release state and the
recheck are tracked in the audit file.

Not applicable or deferred, with the reason:

- **hreflang.** Languages switch on the client (`apps/web/app/i18n/index.ts`) on one URL per page;
  there are no locale URLs to point at (code). Add hreflang only if locale paths ship.
- **FAQPage JSON-LD on `/faq`.** The page has real questions and answers but no schema. Google
  shows FAQ rich results only for well-known government and health sites since 2023-08-08
  (source, https://developers.google.com/search/blog/2023/08/howto-faq-changes), so the gain is AI
  answer extraction only. Wiring it needs the questions moved out of `app/faq/page.tsx` into a
  module a layout can read, and five claim tests repointed. Deferred (inferred cost, unknown gain).
- **Root `/llms.txt`.** The format allows a file at the root or under a path, covering that path
  (source, https://llmstxt.org/). Ours covers `/docs` only. A root file that indexes the public
  site from the sitemap is proposed, not built.
- **Per-page share images.** Every page shares one card (code). Per-page cards are a design task.
- **Plugin and MCP directory detail pages** are indexable but absent from sitemap.xml because their
  data is read at request time (code, `app/plugins/[id]/page.tsx`,
  `app/connectors/mcp-directory/[...id]/page.tsx`).

## Copy backlog (no new claims)

Shorten by cutting existing words only; never add a fact to fit a length.

- Titles over about 60 characters with the ` | AGI` suffix: `/waitlist`, `/web`,
  `/features/tools`, `/features`, `/solutions`, `/agi-work` (inferred from a source scan).
- Descriptions over about 160 characters: more than 30 pages, longest `/desktop`, `/providers`,
  `/customers`, `/features/agents`, `/status` (inferred). Search engines truncate; nothing breaks.
- The root layout description names connectors and automation, which public pages call coming
  soon (code, `apps/web/app/layout.tsx:68`). Public pages set their own description, so only pages
  that skip `buildMetadata` show it (inferred from the source scan).
- The root layout keywords include "no-code automation" and "autonomous agents" (code,
  `apps/web/app/layout.tsx:69-78`), and every page that sets no keywords inherits them, `/faq`
  among them. Google ignores the keywords tag (source,
  https://developers.google.com/search/blog/2009/09/google-does-not-use-keywords-meta-tag), but
  other readers may not, so they get the same treatment as the description.

## Topic clusters

Built from the dated query groups G1 to G5 in
`audit/baselines/seo-ai-visibility-2026-11-07.json` (runtime, 2026-11-07). Each cluster has one pillar page that already exists and supporting pages. A page
joins a cluster only when the claims gate passes for what it says.

| Cluster                   | Reader's question                                          | Pillar (exists)                                  | Supporting pages                                                                           |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| C1 Many models in one app | Can I use several leading assistants' models in one place? | `/web`                                           | `/providers`, `/features/ai-chat`, help model guide                                        |
| C2 Paying for AI          | Is one subscription instead of several worth it?           | `/blog/multi-model-ai-vs-separate-subscriptions` | `/pricing`, `/faq`                                                                         |
| C3 Ongoing work           | An AI workspace with projects, memory and research         | `/features`                                      | `/features/projects`, `/features/memory`, `/features/deep-research`, `/features/artifacts` |
| C4 Coding                 | An agent for code in the editor                            | `/agi-code`                                      | `/vscode-extension`, `/docs` code pages                                                    |
| C5 Browser                | An assistant inside Chrome                                 | `/chrome-extension`                              | help article for the extension                                                             |
| C6 Trust and data         | What happens to my data, and who can see it?               | `/trust`                                         | `/data-use`, `/privacy`, `/security`, `/agent-permissions`                                 |
| C7 Teams and business     | AI for a team with admin control                           | `/business`                                      | `/teams`, `/enterprise`, `/use-cases/*`                                                    |
| C8 Brand                  | What is AGI Workforce and who makes it?                    | `/about`                                         | `/pricing`, `/release-notes`, `/press`                                                     |

Released surfaces come from `apps/web/lib/surface-status.ts:6-13`. On `origin/main` (read
2026-12-12), Web, CLI, VS Code and Chrome are Available now and Desktop and Mobile are Coming soon.
The CLI change to Available now is commit 131d10bdc9; on 2026-12-05 production still listed the CLI
as Coming soon (the production home page description said so), and whether production now carries
that commit is not verified here. CLI acquisition copy waits for that deployment.
Desktop and Mobile stay out of acquisition copy and their pages remain status pages.

Open gap, no recorded decision: whether local models and provider keys belong in acquisition copy.
The home page keywords already name them ('local AI', 'BYOK AI', 'connectors', 'Ollama',
'LM Studio', `apps/web/app/page.tsx:14-28`, served in production). Tracked in the audit file.

## Page plan

| Type          | Exists today (code)                                                                                        | Next pages                                                                              | Gate                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Product       | `/web`, `/agi-code`, `/agi-work`, `/chrome-extension`, `/vscode-extension`; coming-soon pages for the rest | None new; answer-first first paragraph on `/web` and `/agi-code`                        | Released surface                                                                                                                     |
| Feature       | 12 under `/features/*`                                                                                     | A worked example on `/features/deep-research` with a real approved plan and its sources | Latest runtime pass for the feature on web                                                                                           |
| Use case      | 4, from `USE_CASE_CONTENT`                                                                                 | Research and writing, software teams                                                    | Journey seen working (`docs/product/demo-journeys.md`)                                                                               |
| Comparison    | None                                                                                                       | A neutral method page first, then one per alternative                                   | Same criteria for each product, a publisher disclosure, primary sources dated at publication, no win claim without a measured record |
| Documentation | `/docs/*`, getting-started for all six surfaces (`apps/web/content/docs/get-started/`), the help centre    | A model-picker guide                                                                    | Matches shipped UI                                                                                                                   |
| Blog          | One published guide                                                                                        | One post at a time (D-2026-12-02-20)                                                    | Founder approval                                                                                                                     |

Answer-engine practice for every page: the answer in the first two sentences, one H1, headings
phrased as the reader's question where natural, a visible updated date where the content has one,
and a link to the pillar of its cluster. No keyword lists in copy.

## Editorial calendar, first eight weeks

Week 1 starts Monday 2026-12-07. Every item ships only after the founder approves it
(D-2026-12-02-20) and its facts are rechecked against code the day it ships. Video and social
work is in the product-marketing calendar in this folder; this calendar covers pages.

| Week | Work                                                                                                                                                 | Cluster |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1    | Release f8fbf56184 (robots, noindex, public-only sitemap); refetch robots.txt; resubmit the sitemap; URL Inspection on five pillars (founder action) | All     |
| 2    | Cut the long titles and descriptions above; answer-first opening on `/web`                                                                           | C1      |
| 3    | Recheck the live getting-started guides for web, Chrome and VS Code against the shipped UI; draft the model-picker guide                             | C4, C5  |
| 4    | Launch-dependent: release notes entry and `/about` refresh, only if `LAUNCH.publicLabel` names the date                                              | C8      |
| 5    | Deep research worked example on its feature page, with a real plan and sources                                                                       | C3      |
| 6    | Comparison method page (criteria, sources, disclosure); no product verdicts                                                                          | C1, C2  |
| 7    | Trust cluster: link `/data-use`, `/privacy` and `/agent-permissions` from each pillar; FAQ answers rechecked                                         | C6      |
| 8    | Measure: first 28 days of Search Console data and the five-prompt AI answer check from the audit; pick the next cluster from data                    | All     |

## Measurement

The method is in `audit/live-check/seo-ai-visibility.md`, Measurement method. Search
Console access for the domain is unknown as of this page (the audit recorded it denied on
2026-11-07). Report organic position, mention rate, recommendation rate and citation rate
separately, with sample sizes. No ranking or citation gain is claimed until measured.

## Founder actions

1. Release f8fbf56184 (robots, noindex, public-only sitemap) and 131d10bdc9 (CLI status), refetch
   robots.txt, and resubmit `sitemap.xml` in Search Console and Bing Webmaster Tools.
2. Grant Search Console and Bing access to an account the company owns, and confirm the Search
   Console generative AI setting leaves the site eligible for AI Overviews and AI Mode.
3. Approve each new page and post before it ships.
4. Decide whether a root `/llms.txt` and FAQPage JSON-LD are worth building now.
5. Decide whether local models and provider keys may appear in acquisition copy and keywords.
