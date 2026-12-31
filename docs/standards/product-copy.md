# Product copy: voice and tone

Status: Current
Owner: Design system maintainers
Last updated: 2026-12-30

The list of "can make mistakes" notices was read against the code on 2026-12-26. The rest was last read on
2026-12-05.

Applies to every word a user reads inside the six apps: labels, buttons, notices, errors,
empty states, confirmations and settings text. Help, support, docs, legal and marketing pages
follow the same voice but keep their full length (`docs/product/experience-contract.md`, section 2, item 13).

This guide states the voice and points to the owners of each rule. It does not repeat them:

| Question                                                           | Owner                                                                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| What a product or the company is called                            | `packages/contracts/types/src/product-names.ts`; `pnpm check:product-names` checks the app manifests and retired spellings only |
| What a term means                                                  | `packages/contracts/types/src/terminology.json` (engineering terms); `knowledge-base/00-start/glossary.md` maps labels to code  |
| Visual design, layout and chrome                                   | `.agents/skills/agiworkforce-design/SKILL.md`                                                                                   |
| Prose patterns that read as machine-made                           | `.agents/skills/antislop-copywriting/SKILL.md`                                                                                  |
| Which error class a failure is in, and what the reader can do next | `packages/contracts/types/src/error-taxonomy.json` (`pnpm check:error-model`)                                                   |
| Raw upstream text reaching a user                                  | `pnpm check:raw-error-to-user`, `pnpm check:delivered-error-messages`                                                           |

## Voice

We sound like the apps our users already know. AGI Workforce is the ChatGPT and Claude apps with
free choice of model and provider (`.agents/skills/agiworkforce-design/SKILL.md`, rule 1), so
copy follows the leaders where they agree and takes the clearer one where they differ.

- **Plain words.** Say what happens, in the words a user would say. No buzzwords, no hype, no
  claim the product cannot back (`antislop-copywriting`, Tone and Voice).
- **Calm and specific.** Name the thing, the time and the next step. "Resets Thursday at 6 PM"
  beats "Try again later".
- **Short.** In-product notices and disclaimers stay under one line on every product surface
  (`docs/product/experience-contract.md`, section 2, item 13, owner instruction of 2026-11-27).
  The rule counts rendered lines, not sentences: a fact and a next step in two short sentences
  comply when they fit the column, and an error notice is a notice.
- **No em dashes** in copy or in any tracked file the guard scans (it skips a short list of
  vendored, licence and migration paths). A comma joins two clauses, a colon introduces a label,
  a period ends a sentence (`scripts/check-em-dash-in-copy.mjs`, `pnpm check:em-dash`).
- **Second person, active voice.** "You have reached a usage limit", not "A usage limit has
  been reached".

## How long a text may be

Owner instruction of 2026-12-30: the interface is concise. A screen shows only what its reader
needs to decide or act now; background, mechanics and policy live in Help, Docs, the legal pages
or the setting they belong to.

| Text                       | Length and content                                                                                                                                  | Example                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Toggle or setting          | One sentence that says what turning it on does. No how, no why                                                                                      | "Reads each finished reply aloud in the voice below."                         |
| Helper text, section intro | One sentence, or nothing when the label is enough                                                                                                   | "Choose which tools run on their own, ask first or are blocked."              |
| Empty state                | What appears here, and the way to fill it                                                                                                           | "No shared chats yet. Use Share in a chat to create a read-only link."        |
| Error                      | What failed, then the next step. "Couldn't X. Try again." Name data that was not changed or sent only when the reader would worry                   | "Couldn't check your billing, so nothing was deleted. Try again."             |
| Irreversible confirmation  | What is lost, who loses it, what stays, then "This can't be undone."                                                                                | "All memories on this device are deleted. This can't be undone."              |
| Disclosure                 | Never dropped to save space: what is shared, with whom, whether it may train a model, where it is kept, what it costs and who can see it, each once | "To answer you, AGI Cloud sends your messages, photos, files and voice to: …" |

- Use contractions: "can't", "isn't", "you're".
- Leave out reassurance ("rather than", "never silently"), the names of our own systems (webhook,
  ledger, entitlement, admission) and what the product does not do, unless the reader could
  reasonably expect it.
- Say a fact once per screen. A heading, its helper text and its toggle do not repeat each other.
- Text the law or an app store requires stays on its screen, in as few words as it allows.

## How the leaders write it

Dated examples. Official means the vendor published the string; observed means our own
screenshots of the product.

| Leader  | Example                                                                                                                         | Source                                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude  | "5-hour limit reached - resets [time]"; "You've reached your weekly limit. It resets [day] at [time]."                          | Official: support.claude.com/en/articles/12466728 (updated 2026-10-30, read 2026-12-05); also `docs/research/claude-chatgpt-comparison-2026-11-18.md:440` |
| Claude  | "Your message will exceed the length limit for this chat. Try attaching fewer or smaller files or starting a new conversation." | Official, same article                                                                                                                                    |
| Claude  | "Claude is AI and can make mistakes. Please double-check responses."                                                            | Observed 2026-09-04, `docs/research/leader-ui-measurements-2026-09-04.md:61`                                                                              |
| Claude  | "Usage limit reached · Resets Oct 14 at 6:00 PM" with a "Get more usage" button                                                 | Observed 2026-10-13, `docs/research/claude-chrome-ui-reference-2026-10-13.md:224-226`                                                                     |
| ChatGPT | "ChatGPT can make mistakes. Check important info."                                                                              | Observed 2026-09-04, `docs/research/leader-ui-measurements-2026-09-04.md:61`                                                                              |
| ChatGPT | An image limit offers the upgrade "or try again tomorrow at 7:20 PM"                                                            | Observed 2026-12-01, `docs/research/chatgpt-plans-observed-2026-12-01.md:233-234`                                                                         |
| Gemini  | A limit notification says when the limit refreshes; the exact string is not published                                           | Official: support.google.com/gemini/answer/16275805 (read 2026-12-05); in-product wording unknown                                                         |

What they share: the product names itself, one sentence states the fact, a second short one
gives the next step, and a limit always carries its reset time. No ChatGPT string here is
official: OpenAI's help pages were not read for this guide, so its rows are observed only.

## Our recorded rules

| Rule                                                                                                             | Decision                                                                                       | Enforced by                                                                  |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Product names carry the AGI prefix (AGI Chat, AGI Code and so on); AGI Workforce is the company and website only | D-2026-12-02-15 (`docs/decisions/2026-12-02-founder-decisions.md:67`)                          | `pnpm check:product-names`, retired and doubled spellings only               |
| Never type a product name as a literal; read it from `PRODUCT_NAMES`                                             | `packages/contracts/types/src/product-names.ts:7-13`                                           | Unknown: no guard found                                                      |
| Plan usage is a percentage used and a reset time, never credits; credits appear only for credits a user bought   | D-2026-12-01-09 (`docs/decisions/2026-12-01-free-and-plan-limits.md:57`)                       | Unknown: no guard found                                                      |
| A Free account's usage screen shows only Upgrade, on every surface                                               | D-2026-12-02-06; R-05 (`docs/decisions/2026-11-28-recorded-founder-instructions.md:34`)        | `UsageSection` test named in R-05                                            |
| A limit notice names when usage resets and never leaves Upgrade as the only way on                               | D-2026-12-01-06 (`docs/decisions/2026-12-01-free-and-plan-limits.md:43`)                       | Unknown: no guard found                                                      |
| An irreversible action asks first, and the question names the consequence, not "are you sure"                    | `AGENTS.md` section 9; `useConfirmAction` in `packages/ui/ui/src/primitives/ConfirmAction.tsx` | Review only                                                                  |
| No model ID or model name typed in copy or docs; read the display name from the catalog at runtime               | `AGENTS.md` section 4                                                                          | `pnpm check:model-id-literals` (flags catalog IDs and catalog display names) |

## Labels

- Sentence case for buttons, headings and menu items: "Use reset", "Remove limit", "Save limit"
  (`apps/web/features/settings/sections/UsageSection.tsx:481,628,666`).
- A button is the verb it performs, and the confirm button repeats the verb from the question:
  "Use your reset?" then "Use reset" (`UsageSection.tsx:478-481`).
- A progress label is the same verb in the present tense with an ellipsis: "Saving…",
  "Removing…" (`UsageSection.tsx:666,675`).
- A value that cannot be read says "Unavailable" and its detail says why and what to do
  (`UsageSection.tsx:371`).

## Error messages

Write what happened, then what the reader can do. The target is that the second sentence
follows the error class's `suggestedAction` in `error-taxonomy.json` (sign in, request access,
upgrade, retry). Today no client reads it: `suggestedAction` is used only in
`packages/contracts/types/src/error-taxonomy.ts`, `lifecycle-status.ts` and
`scripts/check-error-model.mjs`, and the web chat strings below are hand-written constants in
`turn-error-notice.ts`. Keep a hand-written remedy consistent with the class's
`suggestedAction`. Never show an upstream provider's raw text.

| Good, from our UI                                                                                                                | Why                                                    |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| "This model took too long to answer. Try again or pick a faster one." (`apps/web/features/chat/lib/turn-error-notice.ts`)        | Fact, then two concrete ways on                        |
| "Your workspace admin turned this off. Ask them if you need it." (`turn-error-notice.ts`)                                        | Says who decided and who can change it                 |
| "Couldn't save usage limit reset alerts. Try again." (`apps/mobile/src/features/settings/notifications/useCloudReminders.ts:41`) | Short, one line, one action                            |
| "Your 5-hour and weekly limits go back to full now. This uses one reset and can't be undone." (`UsageSection.tsx`)               | Confirmation names the effect and that it is permanent |

Patterns to avoid, each found in our source:

- **One idea, five wordings.** The "can make mistakes" notice is written separately in
  `apps/web/features/chat/components/Composer/ChatComposerNew.tsx` (`MISTAKES_REMINDER`, "AGI"),
  `apps/web/lib/compliance/ai-act.ts` (`AI_ACCURACY_DISCLAIMER`, "AGI"; only tests read it),
  `apps/cli/src/onboarding.rs` ("AGI"), `packages/ui/unified-chat/src/components/Disclaimer.tsx`
  ("AI") and `packages/contracts/compliance/src/article50-disclosure.ts`
  (`SHORT_DISCLOSURE_SUMMARY`, "an AI"), which the Mobile first screen shows. Two say "AI"
  instead of the product, and the check instruction changes each time. The leaders keep one
  sentence everywhere. This guide does not set the canonical wording; no decision records one.
  The web composer renders its line, while the comment in `ai-act.ts` says the line was removed
  from the product on 2026-09-05; one of the two is wrong. Read on 2026-12-26.
- **Sending the user elsewhere for the answer.** The generic limit fallback says to open Usage
  to see when it resets (`turn-error-notice.ts:162-163`) instead of stating the time, which
  D-2026-12-01-06 asks for. A separate paywall slot can carry the reset time
  (`apps/web/features/chat/lib/quotaPaywallSlot.ts:54-106`); whether a user can see the fallback
  without it is not verified.

Strings in `turn-error-notice.ts` go through `translateUi` (line 249), so a wording change also
updates the locale catalog (`pnpm check:i18n-parity`).

## Before you ship copy

Run `pnpm check:em-dash` and `pnpm check:model-id-literals`, and `pnpm check:i18n-parity` when
a translated string changes. No guard reads a typed product name or a missing reset time, so
check those by hand. Then read the string at its real width in the running app: a notice that
wraps to a second line breaks the one-line rule.
