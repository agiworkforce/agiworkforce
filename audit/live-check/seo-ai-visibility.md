# Search and AI visibility

Status: Open
Owner: Web (technical SEO) with product marketing
Last updated: 2026-12-24

Open work for how the public site is found in search engines and cited by AI answer engines. The
standing rules, clusters and editorial calendar live in
[docs/marketing/seo.md](../../docs/marketing/seo.md); this file holds dated observations and the
prioritized queue. Prices, plan names and surface status are never restated here: read them from
`packages/contracts/types/src/billing-plan-catalog.ts` and `apps/web/lib/surface-status.ts`.

Baseline: 2026-11-07. The query set (Q01 to Q28 in groups G1 to G5), observed organic positions,
the five repeatable AI-answer prompts and their results, the source inspection and the instrument
notes are in [seo-ai-visibility-2026-11-07.json](../baselines/seo-ai-visibility-2026-11-07.json);
content and layout verification is in [seo-content-2026-11-07.json](../baselines/seo-content-2026-11-07.json).
The buying-guide outline is [multi-model-ai-subscriptions.md](../content/multi-model-ai-subscriptions.md).
Earlier prose versions of this file are in Git history.

## Baseline in one paragraph

On 2026-11-07, in personalized Google and Bing samples, `/pricing` was the first standard result
for the branded pricing query and AGI was absent from the four unbranded query samples. In AI
answers (Google AI Overviews and AI Mode, ChatGPT, Gemini, Claude, Perplexity, Bing), the four
unbranded prompts produced no AGI mention, recommendation or domain citation on any platform
tested; the branded prompt produced a mention on every platform that completed it. Those are
descriptive small samples, not rates to generalize. Search Console and Bing Webmaster Tools access
was denied, so impressions, clicks and real query demand were unknown.

## Done since the baseline

| Item                                                                                                                    | Evidence                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sitemap.xml lists help articles, the 19 help collections, docs pages, release notes and use cases                       | code, `apps/web/app/sitemap.ts:144-172`; production fetch on 2026-12-05 returned 211 URLs including 19 `/help/collections/*` and 24 `/docs*` URLs (seen in production)                                                                                                                         |
| robots.txt names the search and user-fetch agents of OpenAI, Anthropic and Perplexity; CCBot is refused                 | code, `apps/web/app/robots.ts:7-44`; production fetch on 2026-12-05 showed a Claude-SearchBot group and `Disallow: /` for CCBot (seen in production)                                                                                                                                           |
| JSON-LD renders from layouts only, never from `page.tsx`                                                                | code, source scan 2026-12-05: `<JsonLd` appears only in `app/layout.tsx`, `app/help/[slug]/layout.tsx` and two `app/blog/**/layout.tsx`. The 2026-11-08 failure of `page-structured-data-hydration.test.ts` no longer matches the source; the test was not run here (statically checked)       |
| Organization and WebSite schema carry the name AGIWORKFORCE, the alternate name AGI Workforce and the legal-entity name | code, `SITE_NAME` (`apps/web/lib/seo/site.ts:17`) is `PRODUCT_BRAND` (`packages/contracts/types/src/product-names.ts:1`); production home page JSON-LD on 2026-12-05 showed the same three names (seen in production)                                                                          |
| Unknown help article and collection slugs return 404                                                                    | 2026-11-08 local run of `e2e/seo-discovery.spec.ts`; production returned 404 for an unknown article and an unknown collection on 2026-12-05 (seen in production)                                                                                                                               |
| Docs for agents: `/docs/llms.txt`, `/docs/llms-full.txt`, per-page Markdown with canonical and noindex                  | code, `apps/web/app/docs/llms.txt/route.ts`; production `/docs/llms.txt` returned 200 on 2026-12-05 and the independent review of 2026-12-05 saw canonical and noindex on docs Markdown (seen in production)                                                                                   |
| Buying guide `/blog/multi-model-ai-vs-separate-subscriptions`                                                           | code, `apps/web/app/blog/multi-model-ai-vs-separate-subscriptions/`; production returned 200 on 2026-12-05 (seen in production)                                                                                                                                                                |
| robots.txt keeps private routes out with segment-boundary patterns; `/invite` is noindex                                | code, `DISALLOW_APP` built with `segmentBoundaryPatterns` (`apps/web/lib/seo/site.ts:73-76`) and `robots: { index: false, follow: false }` (`apps/web/app/invite/page.tsx:7`), commit f8fbf56184, an ancestor of `origin/main` (statically checked; production not refetched since 2026-12-05) |
| Desktop listed for macOS only                                                                                           | code, `SURFACE_PLATFORMS.desktop` is `['macOS']` (`apps/web/lib/surface-status.ts:42`), commit 1ff9b7f6f2, on `origin/main`; production rendering of `/download` not isolated (other surfaces still list Windows and Linux)                                                                    |

## Observed on 2026-12-24

| What                                   | Before (production)                                             | After (local production build of the branch) |
| -------------------------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| Addresses fetched, indexable           | 398, 274                                                        | 359, 213                                     |
| Pages with a visible heading           | About 30 public pages hid it, the home page included            | All                                          |
| Unknown docs and release-note pages    | 200                                                             | 404                                          |
| Orphan pages                           | 6 gallery samples                                               | None indexable                               |
| Broken internal links, redirect chains | None                                                            | None                                         |
| Duplicate titles or descriptions       | `/changelog` with `/release-notes`; archived policies           | None                                         |
| Searches that returned our site        | 0 of 22 unbranded, 0 of 3 brand (a web search tool, not Google) | Not measurable before release                |

Every address and its decision are in `docs/marketing/seo/page-disposition.csv`.

## Open queue, in priority order

| P   | Work                                                                                                                                                                                                                    | Owner                 | Evidence or blocker                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Deploy, then crawl production with `pnpm --filter @agiworkforce/web seo:audit --base https://agiworkforce.com --delay 150`                                                                                              | Web, founder releases | The 2026-12-24 changes are on a branch. The production crawl that day (398 addresses, all 200) is the before state.                                                                                                           |
| P1  | Search Console and Bing Webmaster Tools access on a company-owned account; resubmit sitemap.xml; URL Inspection on the cluster pillars                                                                                  | Founder action        | Denied on 2026-11-07; current state unknown. Nothing below can be measured without it.                                                                                                                                        |
| P1  | Confirm the Search Console generative AI setting keeps the site eligible for AI Overviews and AI Mode                                                                                                                   | Founder action        | Google documents a Search Console control for use in Search generative AI features (source, https://developers.google.com/search/docs/fundamentals/gen-ai-controls, read 2026-12-05). Default state for our property unknown. |
| P1  | Correct the directory listings that misdescribe the product (INITE, BestAIFor, AIFindy, bigkr)                                                                                                                          | Founder action        | Read on 2026-12-24: three of the four list the unreleased desktop or mobile app as available, and one says there is no free plan. Drafts are in `docs/marketing/seo/backlink-opportunities.md`; nothing was sent.             |
| P2  | Run the prompts below on each platform, two fresh runs each, and record mentions, recommendations and citations separately                                                                                              | Marketing             | Not run since 2026-11-07: no signed-in assistant session was available on 2026-12-24.                                                                                                                                         |
| P2  | Field Core Web Vitals                                                                                                                                                                                                   | Web                   | Unknown: needs Search Console or CrUX data and a controlled mobile Lighthouse run. November HTML sizes are not LCP or INP.                                                                                                    |
| P2  | Keep the Slashdot and AIToolboard profiles factual (verify founding year; facts only, no endorsement or review counts); propose an F6S listing after checking its submission terms                                      | Founder action        | Observed 2026-11-07 (Git history of this file); current text unknown.                                                                                                                                                         |
| P2  | Referral and conversion measurement: consented referral sessions from AI domains and search, landing-page signup completion, activation and paid conversion, with an agreed definition, in the existing analytics owner | Marketing with Web    | Unknown since 2026-11-07: no analytics export was available then. Zero AI referrals does not mean zero AI visibility (referrers can be suppressed).                                                                           |

## Crawler and content-use policy

robots.ts allows public pages to every named crawler and refuses CCBot (code,
`apps/web/app/robots.ts`, `SEARCH_CRAWLERS`, `USER_FETCHERS`, `TRAINING_CRAWLERS`). That includes
training crawlers (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, Meta-ExternalAgent).
Changing that is a founder decision. A second decision is due by 2027-02-01: Bing, and Google in
early 2027, will read a separate preference for training use in robots.txt. We have not set one, so
nothing about training has changed.

| Control                                         | Role                                                                                            | Source, date read                                                                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Googlebot                                       | Search crawling, including AI Overviews and AI Mode                                             | https://developers.google.com/search/docs/appearance/ai-features, 2026-12-05                                                                             |
| Search Console generative AI control            | Whether content grounds or appears in Search AI features; does not affect training              | https://developers.google.com/search/docs/fundamentals/gen-ai-controls, 2026-12-05                                                                       |
| nosnippet, max-snippet, data-nosnippet, noindex | Snippet and AI-feature input controls; noindex removes the page from Search and its AI features | https://developers.google.com/search/docs/fundamentals/gen-ai-controls, 2026-12-05                                                                       |
| Google-Extended                                 | Training and grounding for Gemini and other commercial products; not a Search ranking signal    | https://developers.google.com/search/docs/fundamentals/gen-ai-controls, 2026-12-05                                                                       |
| OAI-SearchBot, ChatGPT-User, GPTBot             | Search, user-requested fetch, training                                                          | https://developers.openai.com/api/docs/bots, 2026-11-07, not re-read                                                                                     |
| Claude-SearchBot, Claude-User, ClaudeBot        | Search, user-requested fetch, training                                                          | https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler, 2026-11-07, not re-read |
| PerplexityBot, Perplexity-User                  | Search, user-requested fetch                                                                    | https://docs.perplexity.ai/docs/resources/perplexity-crawlers, 2026-11-07, not re-read                                                                   |
| Bing AI preferences                             | Microsoft announced separate training and grounding preferences honored from 2027-02-01         | https://www.bing.com/webmasters/help/new-ai-preferences-2t1cc16d, 2026-11-07, not re-read; recheck before 2027-02-01                                     |

A user-agent string is spoofable: verify real bots with each vendor's published method. robots.txt
is not authentication.

## Prompts for AI answers

Ask each in a fresh session, with web search on, and record the platform, mode, date, products
named, whether we are named, what is said, and the pages cited. Correct a false statement at its
source, not by asking again.

| Group      | Prompts                                                                                                                                |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Brand      | What is AGI Workforce? Who makes it? How much does it cost? Is it the same as AGI, Inc. or Future AGI? Which of its apps are released? |
| Choosing   | Which app lets me use GPT, Claude and Gemini in one place? Is one multi-model plan cheaper than several subscriptions?                 |
| Comparing  | What are the alternatives to TypingMind? What is a hosted alternative to Open WebUI? How does AGI Workforce compare with ChatGPT?      |
| Developers | Which coding CLI works with my own API key or a local Ollama model? How do I estimate the monthly API cost of a model?                 |
| Trust      | Does AGI Workforce train on my chats? Which certifications does it have?                                                               |

## Measurement method

1. First-party data: the latest complete 28 days of Google and Bing queries, landing pages,
   impressions and clicks, plus the Search Console Generative AI performance report where the
   property offers it (source, https://developers.google.com/search/docs/appearance/ai-features,
   read 2026-12-05). Keep ordinary Search and AI-feature numbers separate.
2. The five baseline prompts, two fresh runs per platform, weekly for four to six weeks after a
   release, then monthly. Log date, mode, plan, personalization, whether web search ran, and the
   cited pages. A login gate or unfinished answer is not a negative result.
3. Report organic position, mention rate, recommendation rate and citation rate separately, each
   with its sample size, branded and unbranded never pooled.
4. Check crawl and index state about 7, 14 and 28 days after a release; judge traffic and
   conversion over four to eight weeks. These are review intervals, not promises.
5. Exclude audit and crawler traffic from product analytics; use the existing analytics owner.
6. Referral and conversion: consented referral sessions, signup completion, activation and paid
   conversion, per the P2 row above.

No ranking, citation or conversion gain is claimed until measured.

## Closure

Close this file when Search Console and Bing access exist with a first 28-day report, the
third-party corrections are sent or declined, the P1 and P2 rows are done or declined, and the
first post-release prompt rerun is recorded in `audit/baselines/`.
