# Founder decisions of 2026-12-02

Status: Current
Owner: Founder
Last updated: 2026-12-26

**Note, 2026-12-26.** A decision keeps its own words. Where a later record replaced one, a line that
starts "Later" under it says so.

The founder's direction and decisions of 2026-12-02, taken while reviewing five audits of the
repository (contradictions, documentation, models and routing, architecture, organization). Plan
economics are deliberately left out of this record and kept in the founder's private archive. The
numbers are owned by code: `packages/contracts/types/src/managed-usage-limits.ts` and
`packages/contracts/types/src/billing-catalog.ts`.

## Direction

- **D-2026-12-02-01 ChatGPT, Claude and Gemini are the primary references, across the whole
  stack.** Capabilities, features, workflows, user experience, frontend, backend, architecture,
  infrastructure, security, privacy, policies, safeguards and settings are brought to their level,
  equal or better, from the principle rather than the code. xAI/Grok, Perplexity and Manus are
  additional references (`docs/product/competitive-guidance.md`).
- **D-2026-12-02-02 Agents own the engineering.** The founder gives direction; agents investigate,
  research, decide, implement, verify and document. The founder is asked only what AGENTS.md
  section 10 reserves: research exhausted, a business preference that cannot be inferred, new
  recurring or idle cost or a purchase (with the cost and the cheaper option), an irreversible
  business-critical action, or legal and other external review.
- **D-2026-12-02-03 The harness is the product.** Tools, planning, delegation, context and memory,
  files, code, browser, connectors and MCP, permissions, background work, recovery, observability
  and verification work alike on all six surfaces for any model a user picks, so a delegated goal
  is planned, executed, checked and reported.
- **D-2026-12-02-04 Agent work runs in small waves**, with a report between waves, never one long
  run.

## Plans, usage and credits

- **D-2026-12-02-05 Free stays more generous than Basic until 2027-01-01.** There are no users yet,
  and Free exists so people can test the product and stay. The plan numbers are revised before
  checkout opens; until then upgrade copy sells models and features, not more usage.
  - Later: the Basic plan was removed (D-2026-12-24-05). The Free allowance changes with that release
    and before checkout opens (`2026-12-24-basic-plan-removed.md`).
- **D-2026-12-02-06 Free's usage screen stays Upgrade-only**, on every surface. Limit notices still
  name when usage resets (D-2026-12-01-06).
- **D-2026-12-02-07 Purchased and bonus credits stay usable without an active paid plan**, at
  credit prices. Web credits expire 12 months after purchase (6 months in Japan) with a reminder
  before expiry; store packs never expire. The web minimum purchase is $20. The wording follows the
  published policies of ChatGPT, Claude and Gemini (D-2026-12-02-24).
  - Later: D-2026-12-24-06 lets a person on Free buy credits without a subscription and lowers the
    smallest web purchase.
- **D-2026-12-02-08 Free's shared daily stop scales with active Free accounts** under a fixed
  ceiling, and its tripping alerts the founder. Figures: private archive.
- **D-2026-12-02-09 Enterprise default spending terms are approved as seeded** in migration 0436:
  a per-seat monthly ceiling until activation, suspension after 14 days overdue, and alerts at 80%
  and 100%. Each contract may set its own terms.
- **D-2026-12-02-10 Stored plan keys are renamed as approved on 2026-11-29**, in one step with no
  aliases, including Stripe metadata and the app stores.

## Models

- **D-2026-12-02-11 Open-weight models first, on US-operated hosts that state US processing.**
  The newest Moonshot and Xiaomi models are added (catalog notes of 2026-12-02). Direct
  DeepInfra and Together accounts serve open-weight routes alongside OpenRouter. Both models ship
  in a follow-up pull request once their release certification (14C.591) is complete; the branch
  is `fin/models-kimi-mimo`.
- **D-2026-12-02-12 Moonshot's newest model is available on Premium and up, including Auto**, by
  founder exemption from its 2026-11-30 safety screen. It ships in that follow-up pull request once
  its release certification (14C.591) is complete.
  Note of 2026-12-29: "including Auto" is replaced by D-2026-12-29-02. Auto no longer chooses it; a
  person who picks it gets it as decided here.
- **D-2026-12-02-13 No test spend for models already serving.** Models that serve without a safety
  screen or eval gate keep serving under dated founder exemptions recorded on their catalog rows.
- **D-2026-12-02-14 Google's top Gemini model (the Argon row) moves from Premium to Max.**

- **D-2026-12-02-25 The model picker offers two choices, Auto and Fast, with More models under
  them.** The founder said the picker gives too many options and should offer two; asked whether
  to keep the full list he answered "Yes, keep More models" and added "but that should be based on
  the plan". Auto stays the default and picks a model for each message. Fast answers with the
  quickest model the plan includes. Thinking stays the switch beside the picker, not a picker row.
  More models opens the full list: models in the plan can be used, higher ones read "Upgrade to
  use" with the plan's name. It applies to all six apps, built one at a time. A new chat opens on Auto until the person
  chooses, then on their last choice. Built on the web app on 2026-12-09 (Fast is the shared
  routing choice `speed`, the economy routing profile, and the Best and Economy choices stay valid
  for stored chats and API callers); the other apps follow under
  `PICKER-AUTO-FAST-OTHER-SURFACES-01` in `audit/registers/known-flaws.md`. D-2026-11-12-07 is not
  withdrawn: the mobile picker keeps Auto alone with its filters, and no routing choice is sent,
  until its Auto and Fast rebuild is made; whether the filters stay beside Fast is open there. Leaders checked on
  2026-12-02: ChatGPT simplified its picker and put legacy models behind Configure; Gemini offers
  Fast, Thinking and Pro, and its Free users see only Auto. The web picker follows that: on Free it
  shows Auto and More models, since Auto is already held to the economy profile there. Voice settings offer the same two choices
  as the picker, Auto and Fast, and a chat keeps the routing choice made in it.
  - Later: D-2026-12-12-05 to -08 (`2026-12-12-model-picker-like-mobile.md`) replaced this layout on
    web, desktop and Chrome. Auto stands alone, and the fast choice is a filter shown while Auto is
    selected.

## Brand, data and repository

- **D-2026-12-02-15 Product names carry the AGI brand:** AGI Chat, AGI Code, AGI Desktop, AGI
  Mobile, AGI CLI, AGI Extension and AGI Work. "AGI Workforce" names only the company and the
  website. Supersedes the plain-names direction of 2026-11-07.
  - Later: D-2026-12-24-01 dropped the name AGI Work. A run that needs a name is a "task".
- **D-2026-12-02-16 Deleted chats and projects are purged for good 30 days after deletion**, in
  every store, after a recovery check, so the privacy page's promise holds.
- **D-2026-12-02-17 Production migrations 0426 to 0462 are approved** for the next deploy the
  founder requests, in their required order, after a database backup branch.
  - Later: applied; `scripts/config/production-migrations-applied.json` holds the current level. The
    backup branch step was dropped by D-2026-12-03-02.
- **D-2026-12-02-18 The repository stays public** until revenue covers a private move. Cost and
  margin figures leave the public tree from now on.
  - Later: the first sentence is superseded by D-2026-12-24-08 and D-2026-12-25-02: the repository
    becomes private once its checks run on our own machines. Decided, not done on 2026-12-26. The
    second sentence, no cost or margin figure in the public tree, still holds.
- **D-2026-12-02-19 Hosting stays on Vercel**, on the Pro plan.
  - Later: superseded by D-2026-12-25-02, which moves the full stack to the Mac Studio. Decided and
    prepared, not done: on 2026-12-26 production still runs on Vercel and Neon.
- **D-2026-12-02-20 Blog posts are published one at a time after the founder approves each.**

## Legal and policy

- **D-2026-12-02-21 Price changes are announced by email and in the product**, take effect only at
  renewal, and leave the subscriber a right to cancel first. The subscriber email is built before
  any repricing, and the Terms say so.
- **D-2026-12-02-22 Security reports get no fixed acknowledgement time** on any page. Decision 7
  of 2026-10-22 is withdrawn.
- **D-2026-12-02-23 False statements on legal pages are corrected now**, conservatively worded.
- **D-2026-12-02-24 No counsel is retained.** Legal and policy text follows the published policies
  of ChatGPT, Claude, Gemini and similar products, written in our own words and never copied, with
  the stricter practice winning.
