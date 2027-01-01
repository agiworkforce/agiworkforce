# Search and AI-search plan

Status: Current
Owner: Web (technical SEO) with product marketing
Last updated: 2027-01-01

How the public site is found in search engines and cited by AI answer engines: the rules the code
enforces, the page architecture and the work that comes next. Dated observations live in
`audit/live-check/seo-ai-visibility.md` and `audit/baselines/`. The claims gate in
[README.md](README.md) applies to every page below.

| Record                                                         | What it answers                                                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [seo/brand-facts.md](seo/brand-facts.md)                       | What we may say about the company and product, and the code that owns each fact                 |
| [seo/page-disposition.csv](seo/page-disposition.csv)           | Every public address, the decision taken, its title and heading before and after, and its links |
| [seo/redirect-map.csv](seo/redirect-map.csv)                   | Every permanent redirect and how it was checked                                                 |
| [seo/keyword-map.csv](seo/keyword-map.csv)                     | The one topic, reader and next step each page owns                                              |
| [seo/competitor-research.md](seo/competitor-research.md)       | Who answers each question today and which pages we built or refused                             |
| [seo/backlink-opportunities.md](seo/backlink-opportunities.md) | Listings to correct or request, with unsent drafts                                              |
| `audit/live-check/seo-ai-visibility.md`                        | Open work, crawler policy, prompts for AI answers and how to measure                            |

## Technical rules the code owns

| Concern                                                  | Owner                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Site address, search name, share image, crawl exclusions | `apps/web/lib/seo/site.ts`                                                                     |
| Title, description, canonical, share cards               | `buildMetadata` in `apps/web/lib/seo/metadata.ts`                                              |
| Which pages are public, their name, summary and section  | `apps/web/lib/seo/public-pages.ts`                                                             |
| Structured data                                          | `apps/web/lib/seo/structured-data.ts`, rendered from layouts only                              |
| robots.txt                                               | `apps/web/app/robots.ts`                                                                       |
| sitemap.xml, the HTML sitemap and `/llms.txt`            | `app/sitemap.ts`, `app/sitemap-page/page.tsx`, `lib/seo/llms-text.ts`, all from the registry   |
| Redirects                                                | `apps/web/next.config.ts`                                                                      |
| The audit that reads every page as served                | `apps/web/scripts/seo-crawl.mjs`, run by CI and by `pnpm --filter @agiworkforce/web seo:audit` |

1. **One name.** Titles, share cards and structured data say "AGI Workforce" (`SITE_DISPLAY_NAME`).
   "AGIWORKFORCE" is an alternate name only. `SITE_NAME` keeps the old form because authenticator
   apps show it.
2. **One registry.** A new public page is one entry in `public-pages.ts`. That puts it in the
   sitemap, the HTML sitemap, `/llms.txt` and the breadcrumbs. A page missing from it fails a test.
3. **Every page sets its own canonical** through `buildMetadata`. The root layout's canonical is
   `/`, so a page that skips it declares itself a copy of the home page.
4. **The heading is text.** Every public page has one visible H1 and its answer under it, in the
   served HTML. Mock-ups of the product carry `data-nosnippet`.
5. **Nothing streams ahead of a public page.** A `loading.tsx` or an identity boundary above a page
   sends 200 before the page can say not found, and sends the text as a hidden block that needs a
   script. An indexable page has neither (`identityMayStreamAhead`,
   `__tests__/route-loading-boundaries.test.ts`); `/status` alone keeps one, for its live checks.
6. **robots.txt** blocks the signed-in product and the sign-in flow behind its entry pages at
   segment boundaries, so `/openapi.json` stays open. Sign-in entry pages stay crawlable and carry
   noindex, because a crawler reads noindex only on a page it may fetch.
7. **Every crawler we allow shares one group**, so a rule cannot apply to one and miss another.
   Search, user-fetch and training crawlers are named; CCBot is refused. Changing the training list
   is a founder decision.
8. **The sitemap** holds only indexable, canonical, 200 addresses. `lastmod` appears only where the
   content owns a date. There is no `priority` or `changefreq`: Google ignores both.
9. **Structured data states what the page shows.** One linked graph: Organization, WebSite and
   SoftwareApplication with the free offer, then Article, TechArticle, ProfilePage and
   BreadcrumbList where they apply. No ratings or reviews, which we do not have. No FAQPage:
   Google stopped showing FAQ results on 2026-05-07.
10. **`/llms.txt`** is a courtesy file. Google says it does not read one. No gain is claimed for it. Besides the
    page list it says why people use the product, when it fits and when another app fits better, from the same
    facts as the comparison pages. No page or file says "number one" or "the best": nobody has measured it, and a
    claim without proof is false advertising. "Best" appears only as the reader's question, answered by need.
11. **A year in a title is the year of the check.** It is computed from the date the page's facts were
    last read (`COMPARISONS_REVIEWED`, the guide's `updated`, `PUBLIC_MODEL_PRICES_READ`), never
    typed. To move a page to a new year, read its facts again and change that date. Dates of releases,
    policies and past corrections are history and stay. Google names a new date on an unchanged page
    as a warning sign, and may replace a title that disagrees with the page.

Sources for rules 6 to 10, read on 2026-12-24: Google Search Central on robots.txt, sitemaps,
structured data and AI features, and each vendor's crawler page, all listed in the audit file. Rule 11, read on
2027-01-01: Google Search Central on helpful content, publication dates and title links.

## Page architecture

| Reader's question                            | Main page       | Supporting pages                                                         |
| -------------------------------------------- | --------------- | ------------------------------------------------------------------------ |
| What is this and who makes it?               | `/`             | `/about`, `/founder`, `/press`, `/release-notes`                         |
| Can I use several developers' models?        | `/ai-models`    | `/web`, `/features/ai-chat`, `/providers`, `/ai-models/cost-calculator`  |
| Is it worth paying for?                      | `/pricing`      | `/blog/multi-model-ai-vs-separate-subscriptions`, `/compare`, calculator |
| How does it compare with what I use?         | `/compare`      | `/compare/chatgpt`, `/claude`, `/gemini`, `/typingmind`, `/open-webui`   |
| Can it do my work?                           | `/features`     | `/features/*`, `/agi-work`, `/use-cases/*`                               |
| Can it work with my apps?                    | `/integrations` | `/connectors`, `/plugins`, `/skills`, `/connectors/mcp-directory`        |
| Can I code with it on my own key or machine? | `/agi-code`     | `/cli`, `/vscode-extension`, `/byok`, `/local`, `/docs`                  |
| Can my team use it safely?                   | `/teams`        | `/enterprise`, `/trust`, `/security`, `/agent-permissions`               |

Every page links to its main page, and every main page links down. The header carries the main
pages; the footer carries the rest. A page that answers a question another page already owns is
merged into it, with a permanent redirect.

## Writing for a page

Answer in the first two sentences. One idea a section, headings that say something on their own,
short sentences, a visible date where facts age, and a source for every fact about someone else. No
keyword list, no invented number, no claim the product does not meet today. A comparison names what
the other product does better.

## Backlog

| P   | Work                                                                             | Owner     | Waits for                                                 |
| --- | -------------------------------------------------------------------------------- | --------- | --------------------------------------------------------- |
| P1  | Release these changes, then refetch robots.txt, sitemap.xml and five pages       | Founder   | Deployment                                                |
| P1  | Search Console and Bing Webmaster Tools on a company account; submit the sitemap | Founder   | Account access                                            |
| P1  | Correct the directory listings that name unreleased apps                         | Founder   | Sending the drafts                                        |
| P2  | A guide to paying with a plan or an API key                                      | Marketing | Founder approval of the post (D-2026-12-02-20)            |
| P2  | Plugin and MCP detail pages in the sitemap                                       | Web       | A cached list that does not read the database per request |
| P3  | A share image per page                                                           | Design    | Design                                                    |
| P3  | Comparisons with Poe, Perplexity and Gemini                                      | Marketing | Facts verified on their official pages                    |
| P3  | Addresses per language                                                           | Web       | A decision to ship translated public pages                |

Not planned: pages per city or country, pages per keyword variant, a page per model without text of
its own, and any bought or exchanged link.

## Change record

| Date       | Change                                                                                                                                                                                                                                                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2027-01-01 | Read the facts of the guide, the comparison pages and the 17 listed model prices again on official pages; corrected what had changed; those pages name 2027 in their titles; the guide says how the official plans limit use                                                           |
| 2026-12-24 | Rebuilt the home page around a visible heading and answer; gave about 30 pages a visible heading; merged six overlapping pages with redirects; added the model list, calculator and comparisons; one registry for public pages; linked structured data; `/llms.txt`; crawl audit in CI |
| 2026-12-24 | Redesigned every public page on one design system. Addresses, redirects and structured data stayed as they were; the rules are in `docs/standards/public-site-design.md`                                                                                                               |
| 2026-12-12 | Segment-boundary robots rules and noindex on token pages                                                                                                                                                                                                                               |

## Measuring

The method is in `audit/live-check/seo-ai-visibility.md`. No ranking, traffic or citation gain is
claimed until Search Console and Bing data exist and the prompts have been run again.
