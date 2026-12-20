# Skills and connectors on every plan

Status: Current
Owner: Founder
Last updated: 2026-12-07

The founder's direction of 2026-12-07 on who may use skills and connectors. Plan capabilities and
limits are owned by `packages/contracts/types/src/billing-catalog.ts`, which connectors are
released by `packages/contracts/types/src/connector-release.ts`, and usage metering by the Free
usage windows, not by this record.

- **D-2026-12-07-04 Skills and connectors work on every plan, Free included; usage is the meter.**
  Shown that Free accounts could not connect any app and were refused Word, Excel, PowerPoint and
  PDF files, while ChatGPT and Claude offer both on their free plans, the founder said: "follow
  claude and chatgpt for skills, skills should work, connectors should also work, because i think
  at the end everything comes to the tokens, once the tokens are over anyway users cant do
  anything". Earlier the same day he gave the goal: "we need to be ready with everything for free
  users".
  - **Connectors.** A Free account may connect released connectors and use their tools. What it
    spends is counted against the Free usage windows like any other turn; there is no plan gate on
    the capability.
  - **Skills.** A Free account gets the skills a paid account gets, the ones that make Word,
    Excel, PowerPoint and PDF files included.
  - **Limits stay limits.** Counts that bound cost or abuse (how many connector tools a turn may
    carry, how many custom servers an account may add) remain in the billing catalog, set lower on
    Free than on Basic. Their values are the catalog's to own.
  - **What this does not release.** A connector that is not released stays "Coming soon" on every
    plan. Gmail and Outlook still need the vendor submissions prepared the same day.
  - **Vendor cost.** Google's free Workspace tier is 5,000 MCP requests a day per project and
    product, with paid usage beyond it from 2027-04-01. Free-plan volume counts toward it.
  - **Free's counts.** One custom connector (Claude's free plan allows one) and 25 connector tools,
    against Basic's 5 and 50 (`customMcpServers` and `maxConnectorTools` in the Free row of
    `BILLING_PLAN_PRODUCT_LIMITS`).
  - **Supersedes** the owner decision of 2026-10-22 that connectors and custom MCP servers come
    with paid plans only (`docs/product/definition.md`, Entitlements, and `docs/product/commercial.md`,
    "Not on Free on any surface"), the connector clause of D-2026-11-28-28 in
    `2026-11-28-founder-decisions.md` (a downgrade to Free no longer revokes connectors), E48 in
    `2026-12-04-engineering-decisions.md` (Free's Connectors screen no longer says connectors are not
    in the plan), and the Free text-files-only rule, which no decision record owned: it came in with
    commit `6fac845aac` ("let free accounts make txt, md and csv files") and lived in
    `textFilesOnlyTurn` in the chat route.

- **D-2026-12-07-05 Free keeps four limits the leaders do not all share.** Shown what Claude Free
  and ChatGPT Free include that Free does not, the founder said: "no deep research for free users,
  no image generation for free users, no mid level model for free users, monthly cap should be
  present".
  - **No Deep Research on Free**, although ChatGPT Free has a limited version and Claude Free has
    none: `deep_research: PAID_TIERS` in `packages/contracts/types/src/billing-catalog.ts` (line
    347), with Free's `weeklyDeepResearch` and `monthlyDeepResearch` at 0 (lines 686-687).
  - **No image generation on Free**, although ChatGPT Free has a limited version and Claude Free
    has none: `image_generation: PAID_TIERS` (line 348), Free's `dailyImages` and `weeklyImages` at
    0 (lines 682-683), and `allowImageGeneration: false` in the Free tier policy of
    `packages/contracts/types/src/model-catalog.ts` (line 1324).
  - **No mid-tier model on Free**, although Claude Free includes its mid-tier model: the Free tier
    policy allows only the `workhorse_general` chat slot and the voice slots, with no manual model
    choice (`model-catalog.ts` lines 1305-1320).
  - **Free keeps its monthly usage window** beside the 24-hour and weekly ones, although neither
    leader has a monthly cap: `monthlyCredits` in the Free row of `MANAGED_USAGE_LIMITS` in
    `packages/contracts/types/src/managed-usage-limits.ts` (lines 66-73).
  - Each of the four was already so in the catalog on 2026-12-07; this record changes no code.
