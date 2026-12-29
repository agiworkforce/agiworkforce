# Free for every account, and per-plan limits measured against the leaders

Status: Current
Owner: Founder
Last updated: 2026-12-02

The founder's decisions of 2026-12-01, made after using ChatGPT Free and AGI Free side by side and
comparing the published plans of ChatGPT, Claude, Gemini and Grok
(`docs/research/chatgpt-plans-observed-2026-12-01.md`). Prices stay in
`2026-11-28-global-usd-catalog.md`; plan economics are deliberately left out of this record. The
numbers are owned by code: `packages/contracts/types/src/managed-usage-limits.ts` (usage windows)
and `packages/contracts/types/src/billing-catalog.ts` (feature counts, capabilities, storage).

## Decisions

- **D-2026-12-01-01 Free is open to every account.** Every account gets the Free plan's allowance
  with no invitation and no end date, as ChatGPT Free does. Limits are counted per account; the
  pooled Free budget line stays only as an emergency stop. Migration 0462 sets this, and the
  early-access cohort is off. Since D-2026-12-02-08 that stop scales with active Free accounts
  under a fixed ceiling and pages the founder when it trips.
- **D-2026-12-01-02 Only short windows grow.** Daily and five-hour limits are generous; weekly and
  monthly totals do not change, and every plan keeps the half-price rule
  (`packages/contracts/types/src/billing-revenue.ts`). Each paid plan's five-hour window is half
  its week; Ultra keeps no five-hour cap. Free has a day instead of five hours: it may use 75% of
  its month in any 24 hours and 90% in any week, so the last tenth opens only in the second week,
  and the month resets on the date the account started. Premium is no longer presented as a
  multiple of Basic.
- **D-2026-12-01-03 Paid limits scale with price.** Counting Basic as $5, Premium is 4x Basic, Max
  20x and Ultra 40x; each daily count has a weekly cap of five days' worth. Every count also spends
  from the plan's unchanged usage windows.
- **D-2026-12-01-04 Model access lasts hours, not minutes.** Each model family sits on the lowest
  plan where one five-hour window covers about two hours of steady long answers with thinking
  included. Free gets the everyday class (the fast OpenAI and Anthropic families) and one
  open-weight flash family. Basic adds the other cheap open-weight and lite families, Premium the
  advanced and frontier classes, Max the top class and the costliest frontier family, and Ultra
  every family. Which families sit on each plan is owned by `tierAllowedModels` and each model's
  minimum tier in `packages/ai/model-registry/catalog/models.curation.json`. Free's automatic
  routing stays on the everyday class; Free reaches the open-weight family only by picking it
  (`docs/architecture/provider-routing.md`, AGENTS.md section 6).
- **D-2026-12-01-05 Counts.** Free: no images and no deep research, 5 uploads and 50 web searches a
  day. Basic: 10 images a day, deep research 10 a month, no scheduled tasks. Premium, Max and
  Ultra scale from there; scheduled tasks 10, 50 and 100. Web search always keeps a count.
- **D-2026-12-01-06 At a limit, say when it resets.** Nobody can buy a plan before 2027-01-01, so a
  limit notice names when it resets and never leaves Upgrade as the only way on.
- **D-2026-12-01-07 An upgrade adds only the difference.** A paid upgrade keeps the five-hour and
  weekly use already spent, so the new plan's windows count it. Every plan below Ultra keeps a
  five-hour window, which slows how fast a week can be spent before an upgrade; Ultra has none
  because no plan sits above it.
- **D-2026-12-01-08 Proprietary models get half the week.** Heavy use of a proprietary model is
  cheapest inside its developer's own subscription, so on every paid plan, Ultra included,
  proprietary models may use at most half of each week. Open-weight
  models and the everyday class Auto uses on every plan (the fast OpenAI and Anthropic families) may
  use all of it; a proprietary model that is a plan's default, such as Premium's and Max's, counts. Past the half, a model
  the user picked runs only on usage credits they turned on; otherwise the refusal says when the
  share resets and that open models still work. Auto never draws usage credits for a model the
  user did not pick: once the share is spent it chooses among the models that do not count.
- **D-2026-12-01-09 Plan usage is shown as a share, never in credits.** Every surface shows a
  subscription's usage as the percentage used and when it resets, as ChatGPT and Claude do. Credits
  appear only for credits a user bought (and bonus credits); no client receives or can reconstruct
  a plan's allowance in credits (`docs/product/definition.md`, Billing and Usage). The two are kept
  in different units so nobody mistakes one for the other: plan usage is a share of a window that
  refills on its own, and credits are a balance the user paid for, which goes down only as it is
  spent. The word "credits" never names plan usage.

## Launch infrastructure (same day)

- **D-2026-12-01-10 Uploads ship with basic checks only.** Production sets
  `UPLOAD_SCAN_REQUIRED=false` and no `UPLOAD_SCAN_WEBHOOK_URL` or token, so an upload gets the
  structural, credential, known-bad hash and workspace policy checks and no malware scan; the
  `services/upload-scanner` service stays stopped. No page may claim malware scanning while this
  holds. Restoring the scanner follows `docs/security/upload-scanning.md`.
- **D-2026-12-01-11 The CLI is released.** `SURFACE_STATUS.cli` becomes available once it has been
  exercised in a real terminal against localhost, before its documentation is written.
- **D-2026-12-01-12 Features that need always-on paid infrastructure are Coming soon.** The
  signaling relay behind Remote Control and pairing, and Enterprise SSO on a paid identity tier,
  are labelled Coming soon on every surface and refused by the server
  (`packages/contracts/types/src/remote-control-release.ts`). Per-use services stay live.
  Note of 2026-12-29: for SSO the server refuses switching a connection on. A workspace may prepare
  one and verify its domain, because directory provisioning needs a verified domain and the leaders
  do not tie that to single sign-on. Verifying costs nothing: the paid provider is not called.

## Settled later

- On 2026-12-02 both open items were settled: Free's Auto falls back to the Anthropic everyday
  family when the OpenAI route is unavailable, and the founder closed the Commercial Terms item.
  Further decisions of that day are in `2026-12-02-founder-decisions.md`.
