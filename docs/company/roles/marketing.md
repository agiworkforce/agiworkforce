# Marketing department

Status: Current
Owner: product-marketing-strategist
Last updated: 2026-12-26

This department tells people what the product does, and says only what has been proven. Its eleven roles write positioning, articles, posts, store text, developer guides, demo scripts and experiment plans. Everything they produce is a draft: the founder publishes.

No result is measured yet. `docs/product/success-metrics.md` defines what can be counted, no target is recorded, and the experiment register (`packages/contracts/types/src/experiment-registry.json`) is empty.

[roles/README.md](README.md) explains how to read this page. No source names a head of the department, so the page is held by the role that answers for marketing claims. For management titles, see "Founder title map" in `.agents/skills/agent-workforce/references/roster.md`.

## Roles

Each name links to the full definition. "Done when" adds to the general meaning of done in `AGENTS.md` section 13. `docs/marketing/` belongs to product-marketing-strategist, except the calendar, the video briefs and the search files, which the rows below name (roster, "Write-scope precedence").

| Role                                                                                                        | Accountable for                                                      | Documents it maintains                                                                                                                    | Needs from others                                                                                                     | Done when                                                                       |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [product-marketing-strategist](../../../.claude/agents/marketing/product-marketing-strategist.md)           | What we say, to whom, and the claims ledger behind it                | `docs/marketing/`, except the files other rows name; `apps/web/lib/marketing-constants.ts`                                                | Evidence records from quality; competitor facts from market-competitor-researcher; plan scope from product-strategist | Every claim has a dated record, and claims without one are out of the copy      |
| [brand-strategist](../../../.claude/agents/marketing/brand-strategist.md)                                   | One name, one voice and one look everywhere                          | None yet. Drafts go where the brief says                                                                                                  | The running site and the store text to compare                                                                        | Each difference has a place, the rule it breaks and an owner                    |
| [content-creator](../../../.claude/agents/marketing/content-creator.md)                                     | Blog articles, guides, announcements                                 | `docs/marketing/content-calendar.md`; article drafts in `apps/web/lib/blog/posts/`                                                        | The claims ledger; topics from the search plan                                                                        | Each claim points to the ledger, and the article is still a draft               |
| [social-media-manager](../../../.claude/agents/marketing/social-media-manager.md)                           | Post drafts and a calendar for X, LinkedIn, Instagram and TikTok     | One draft and calendar file, when the brief names it                                                                                      | Approved articles; pictures from demo-video-producer                                                                  | Each post fits the channel's current rules, with the date they were read        |
| [reddit-community-manager](../../../.claude/agents/marketing/reddit-community-manager.md)                   | Which communities we can honestly help, and drafts for them          | One research and draft file, when the brief names it                                                                                      | Help articles to link; the claims ledger                                                                              | Each draft names the community rules it was checked against and says who we are |
| [product-hunt-launch-specialist](../../../.claude/agents/marketing/product-hunt-launch-specialist.md)       | A launch page the founder can post as written                        | The drafts the brief names                                                                                                                | Real screenshots; the launch order from launch-operations-manager                                                     | Every picture is a real capture and every platform rule has a source and a date |
| [seo-aeo-geo-specialist](../../../.claude/agents/marketing/seo-aeo-geo-specialist.md)                       | Being found and correctly understood by search and AI answer engines | `docs/marketing/seo.md`, `docs/marketing/seo/`, `audit/live-check/seo-ai-visibility.md`                                                   | Page changes from web-frontend-engineer; facts from the claims ledger                                                 | Each fix has a test or a visible result, and each observation has a date        |
| [app-store-optimization-specialist](../../../.claude/agents/marketing/app-store-optimization-specialist.md) | The text, keywords and screenshot plan of each store listing         | `apps/extension/docs/chrome-web-store-listing.md` and the listing text fields in `apps/mobile/store-listing/`, when the brief grants them | What the installed app can do, from mobile-engineer and chrome-extension-engineer                                     | Every line is true of that app version and inside the store's limits            |
| [growth-experiment-specialist](../../../.claude/agents/marketing/growth-experiment-specialist.md)           | Experiments that can give a readable answer                          | The designs the brief names                                                                                                               | Metric definitions from product-analytics-reporter; the event from data-engineer                                      | The rule for win, loss and unclear is fixed before the start                    |
| [demo-video-producer](../../../.claude/agents/marketing/demo-video-producer.md)                             | Demo scripts and take plans that show the real product               | `docs/marketing/video-briefs.md`                                                                                                          | Journeys from product-manager; recordings from the test engineers                                                     | Every shot met the pass bar without editing                                     |
| [developer-advocate](../../../.claude/agents/marketing/developer-advocate.md)                               | API guides, recipes and code samples that match the shipped API      | `apps/web/content/docs/api/`, `cookbook/`, `public-repos/agiworkforce/README.md`                                                          | Route and specification fixes from their engineers                                                                    | Each changed statement cites the route or test that makes it true               |

## The claims gate comes first

`docs/marketing/README.md`, "The claims gate", sets four conditions that must all hold: the surface is released, the newest record passes, the record is a real journey, and the viewer can reach the feature. The role files give a shorter version. When they differ, use the four conditions, because they are stricter. That page also holds the rules for every piece of content, such as no invented output, no launch date and no customer names.

## Decisions

"Decides alone" means inside the paths its brief grants. Where the sources give no power, the role proposes and the main session decides. The general rule for publishing is in [decisions-and-approvals.md](../decisions-and-approvals.md#product-money-and-words), and the founder's current list is in `docs/marketing/README.md`, "Founder approval list".

| Role                              | Decides alone                                         | Needs approval from                                                                             | Hands over to                                                               |
| --------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| product-marketing-strategist      | That a claim is not proven and must leave the copy    | Founder, before anything is published; legal-compliance-reviewer, for a claim with legal weight | web-frontend-engineer for layout; product-design-engineer for design        |
| brand-strategist                  | Whether a use breaks the naming standard              | Founder, for any name, logo or identity change                                                  | The owner of each page, string or listing                                   |
| content-creator                   | The outline and wording of a draft                    | Founder, one article at a time (D-2026-12-02-20)                                                | seo-aeo-geo-specialist for page data; social-media-manager for posts        |
| social-media-manager              | The form and proposed date of each draft              | Founder, for every post, reply, follow or account                                               | reddit-community-manager for Reddit; content-creator for long texts         |
| reddit-community-manager          | To drop a community whose rules forbid the post       | Founder, for every post, reply, vote or message                                                 | customer-feedback-analyst for opinions; qa-lead for faults                  |
| product-hunt-launch-specialist    | The order of the gallery and the wording of the draft | Founder, for the listing, its date and its gallery                                              | launch-operations-manager for the day's plan                                |
| seo-aeo-geo-specialist            | Technical search fixes inside its files               | Founder, for search console steps and proof of site ownership                                   | performance-optimization-engineer for speed; content-creator for articles   |
| app-store-optimization-specialist | Listing words inside the store's limits               | Founder, to submit; app-store-release-specialist, for reviewer notes and declarations           | mobile-engineer, vscode-extension-engineer, localization-specialist         |
| growth-experiment-specialist      | That a test cannot give an answer with our traffic    | product-manager, to run it; founder, to switch it on in production or spend                     | experiment-tracker once it runs; product-analytics-reporter for the result  |
| demo-video-producer               | Whether a take passes or is thrown away               | Founder, for provider spend on takes and for publishing                                         | qa-lead, when a step fails: the product is fixed, not the video             |
| developer-advocate                | How to explain a route that already works             | Founder, to publish a repository or package, or run the recipes against the live service        | release-manager for the public repository; the route's engineer for a fault |

No experiment may touch a price, what a plan includes, safety or consent. `pnpm check:experiments` refuses it.

## Escalation

The general table is in [decisions-and-approvals.md](../decisions-and-approvals.md#escalation-by-situation). This department differs in these cases.

- **Published copy turns out to be wrong.** Correct it before writing anything new. Tell the founder, who publishes the correction, and customer-support-specialist, who will get the questions.
- **A record behind a claim is downgraded.** product-marketing-strategist removes the claim everywhere it is used, starting with drafts that wait for approval.
- **Someone asks in public about security, law, prices to come or a launch date.** Do not draft an answer from memory. Security goes to application-security-engineer, law to legal-compliance-reviewer, and the other two to the founder.
- **A user describes a problem in a comment.** It becomes a support case or a fault report without the user's name. It is not a marketing opportunity.
- **A platform's rules forbid the plan.** The plan is dropped, not disguised. We never hide who we are, ask for votes or use a second account.

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No hiring plan is recorded, so what follows is a suggestion.

**Combine the roles into one job, or two.** A first product marketer can hold positioning, brand, content, social posts, communities, Product Hunt, store text, search and demos. Leave two roles out: developer-advocate needs an engineer, and growth-experiment-specialist is of little use before there is traffic.

**Access.**

| Access                                                      | Given                                                                                                                                                                       |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository                                                  | Read. Write if the person edits copy or articles through pull requests                                                                                                      |
| Console role                                                | None to write. Analyst, if the person needs totals and trends                                                                                                               |
| Social, community, Product Hunt and search console accounts | From the founder. The code lists one official profile, on GitHub (`OFFICIAL_PROFILES` in `apps/web/lib/seo/structured-data.ts`). Which other accounts exist is not recorded |
| Store accounts, a budget                                    | No. No advertising budget is approved (`audit/plan/first-customer-validation.md`)                                                                                           |

**First week, in order.** Start with the product marketer row in [the company page](../README.md#what-to-read-first-by-job). Then read:

1. `docs/marketing/README.md`, whole, and learn the claims gate.
2. `docs/marketing/demo-readiness.md`, the claims ledger. Its opening says which parts were read when. `audit/ledger/verification-records.jsonl` may hold newer records.
3. `docs/standards/product-copy.md`, `docs/standards/naming-conventions.md` and `packages/contracts/types/src/product-names.ts`.
4. `docs/marketing/seo.md`.
5. `audit/plan/first-customer-validation.md`, the plan for testing demand. It has not started.

Use the product as a Free user for a day before writing about it: on the live web app once its database answers (`docs/architecture/infrastructure.md`). Until then, a local build with a seeded Free account, which an engineer sets up (`docs/development/local-test-accounts.md`).

**First tasks.**

- Take the claims ledger row by row: check the reason in the last column, which was not re-tested when the outcomes were last compared.
- Check the claims in the three article drafts in `apps/web/lib/blog/posts/`, and give the founder one that is ready to approve.
- Propose wording for the open row in `docs/marketing/positioning.md`, "Product copy and the evidence behind it".

**What the agents keep doing.** Research, first drafts, checks of names and claims, reading platform rules, and the search work inside the code. The person chooses the message, talks to people, and posts once the founder has handed that over in writing. Until then the founder posts.

## Known gaps

- The voice is defined in `docs/standards/product-copy.md`, which applies to words inside the apps and asks marketing pages to follow it. No separate guide for articles, posts or store text exists.
- Most briefs wait for proof on a released build, which this department cannot produce. It depends on [release.md](release.md) and [quality.md](quality.md).

## Related documents

- `docs/product/competitive-guidance.md`: how we compare ourselves with others.
- `docs/product/commercial.md`: what each plan offers and when selling may start.
- `docs/runbooks/public-launch.md`, "Release communications": who writes which text, and when it may go out.
