# Free for every account, and per-plan limits measured against the leaders

Status: Current
Owner: Founder
Last updated: 2026-12-01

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
  early-access cohort is off.
- **D-2026-12-01-02 Only short windows grow.** Daily and five-hour limits are generous; weekly and
  monthly totals do not change, and every plan keeps the half-price rule
  (`packages/contracts/types/src/billing-revenue.ts`). Each paid plan's five-hour window is half
  its week; Ultra keeps no five-hour cap. Free has a day instead of five hours: it may use 75% of
  its month in any 24 hours and 90% in any week, so the last tenth opens only in the second week,
  and the month resets on the date the account started. Basic's month is 800 credits, half its
  price, and Premium is no longer presented as a multiple of Basic.
- **D-2026-12-01-03 Paid limits scale with price.** Counting Basic as $5, Premium is 4x Basic, Max
  20x and Ultra 40x; each daily count has a weekly cap of five days' worth. Every count also spends
  from the plan's unchanged usage windows.
- **D-2026-12-01-04 Model access by class.** Free gets the everyday class (the fast OpenAI and
  Anthropic families) plus the cheap open-weight flash families. Basic adds the advanced class,
  Premium the frontier class, and Max and Ultra the top class. Which families sit in each class is
  owned by `tierAllowedModels` in `packages/ai/model-registry/catalog/models.curation.json`. Free's
  automatic routing stays on the everyday class; Free reaches the open-weight families only by
  picking them (`docs/architecture/provider-routing.md`, AGENTS.md section 6).
- **D-2026-12-01-05 Counts.** Free: no images and no deep research, 5 uploads and 50 web searches a
  day. Basic: 10 images a day, deep research 10 a month, no scheduled tasks. Premium, Max and
  Ultra scale from there; scheduled tasks 10, 50 and 100. Web search always keeps a count.
- **D-2026-12-01-06 At a limit, say when it resets.** Nobody can buy a plan before 2027-01-01, so a
  limit notice names when it resets and never leaves Upgrade as the only way on.

## Open

- Whether Free's Auto falls back to the Anthropic everyday family when the OpenAI route is
  unavailable.
- Written approval from Anthropic under its Commercial Terms section D.4 (competing products).
