# Brand and product facts for public copy

Status: Current
Owner: Product marketing
Last updated: 2026-12-26

What public copy, metadata, structured data and third-party listings may say, and the code that
decides each fact. Read the value from its owner at the time of use. A number typed here would go
stale, so this page holds none except dates.

## Identity

| Fact              | Say                                                                                                                              | Owner                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Name in search    | AGI Workforce. Titles, share cards and structured data use it                                                                    | `SITE_DISPLAY_NAME` in `apps/web/lib/seo/site.ts`                        |
| Wordmark          | AGIWORKFORCE, as an alternate name only. Authenticator entries store it, so it does not change                                   | `SITE_NAME`, `SITE_ALTERNATE_NAMES`                                      |
| What it is        | An AI workspace for chat, research, files, projects and code that runs models from several developers                            | `apps/web/app/page.tsx`, `lib/seo/structured-data.ts`                    |
| What it is not    | Not a model, not artificial general intelligence, not AGI, Inc., Future AGI or Agentic Workforce                                 | `/about`, What the name means                                            |
| Company           | AGI Automation LLC, a United States limited liability company, founder-led                                                       | `apps/web/lib/legal-constants.ts`                                        |
| Founder           | Name and title from the constants; `/founder` is the profile page                                                                | `FOUNDER_NAME`, `FOUNDER_ROLE`                                           |
| App names         | AGI Chat, AGI CLI, AGI Code, AGI Extension, AGI Desktop, AGI Mobile                                                              | `packages/contracts/types/src/product-names.ts`                          |
| Official profiles | The GitHub organization, the VS Code Marketplace publisher and the Chrome Web Store item. No social account is confirmed as ours | `OFFICIAL_PROFILES` in `lib/seo/structured-data.ts`; `surface-status.ts` |
| One experience    | One composer. A multi-step task runs from the same chat (Run as task in the + menu). No Work switch                              | D-2026-12-13-01                                                          |

Short description, for a directory or a profile:

> AGI Workforce is an AI workspace for chat, research, projects and code. It runs models from
> OpenAI, Anthropic, Google and other developers in one place.

Add "It is free to start in a browser" only after the Free entry gate passes
([demo-readiness.md](../demo-readiness.md)). Add that the command line runs on a person's own API key or a local model only
after blocker 14 closes and an answer from a local model is recorded.

## What a plan includes

| Fact                       | Owner                                                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Prices, seats, plan labels | `packages/contracts/types/src/billing-catalog.ts`                                                                |
| Usage windows              | `packages/contracts/types/src/managed-usage-limits.ts`; say a percentage and a reset time, never a message count |
| Models per plan            | `lib/models/public-models.ts` (built from the catalog); shown at `/ai-models`                                    |
| Features per plan          | `BILLING_PLAN_CAPABILITY_TIERS`; use `billingPlanCapabilityPlanLabels`                                           |
| Whether checkout is open   | Set at run time. Use `PAID_UPGRADE_ACCESS_NOTE`; never say a plan can or cannot be bought today                  |

The individual plans are Free, Premium, Max and Ultra; teams buy Standard and Premium seats.
The founder removed Basic on 2026-12-24 (D-2026-12-24-05). A list of plans names all of them or says it is partial.

## Where it runs

| Fact                         | Say                                                                                                                                  | Owner                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Released apps                | Read the labels; never list six apps as available                                                                                    | `apps/web/lib/surface-status.ts`            |
| Own API key                  | CLI and VS Code. The web, Chrome, desktop and phone apps take no key. Not in public copy until blocker 14 closes                     | `BYOK_SURFACES`                             |
| Local models                 | Through Ollama or LM Studio in the CLI. The web app is cloud only. Not in public copy until an answer from a local model is recorded | `CLI_LOCAL_RUNTIMES`                        |
| Connected apps               | Name only what the running deployment offers                                                                                         | `lib/connectors/offered-connector-names.ts` |
| Single sign-on for a company | Coming soon                                                                                                                          | `ENTERPRISE_SSO_COMING_SOON_LABEL`          |

## Never claim

User counts, customers, testimonials, ratings, certifications, uptime history, malware scanning of
uploads, a launch date, "better than" a named product, or that Auto always picks the best model.
The reasons are in [README.md](../README.md), The claims gate, and
[positioning.md](../positioning.md), Never say.
