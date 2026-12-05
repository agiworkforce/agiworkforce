# Context windows by plan, the context-full card, and cost bounds

Status: Current research snapshot
Owner: Product research
Last updated: 2026-12-04
Verified: 2026-12-04
Coverage: official help centers, plan pages and changelogs of ChatGPT, Claude, Gemini, Grok and
Perplexity, read signed out with a summarising fetch tool on 2026-12-04 (US English); plus the
repository model catalog as of the same day. No account was used and nothing was bought.

This note answers one question: what each leader does when a chat fills its context window, by
plan, and what else they do to keep long chats and big inputs from costing too much. It extends
`docs/research/chatgpt-plans-observed-2026-12-01.md` (ChatGPT Free in the product) and
`knowledge-base/50-competitors/context-management.md` (CAP-context-management-01 to -03, traced
2026-11-24). Decisions follow `docs/product/competitive-guidance.md`; nothing here is a decision.

**How to read it.** Each claim has a status:

- **documented**: an official page says it, read on 2026-12-04.
- **observed**: seen in the product, with the capture named.
- **inferred**: follows from documented facts but no page says it.
- **unknown**: no official source found.

Help pages show only relative dates ("Updated yesterday"). They are quoted as shown, with the
access date. Every page went through a summarising fetch tool. Only [O2] and [A2] were fetched a
second time for verbatim text. Other quoted strings are UI labels or short phrases from a single
fetch and may be paraphrased; unquoted text is our own summary.

## 1. Context window by plan

| Product    | Free                                                                | Paid plans                                                                                                       | Status, source                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ChatGPT    | Instant 27K (~12 pages); Reasoning "Varies"                         | Go and Plus: Instant 54K, Reasoning 256K. Pro: Instant 128K, Reasoning 400K. Business and Enterprise: not listed | documented [O1]. The window is shared with system instructions and memories [O1]                                                                                    |
| Claude     | Pricing page: "Up to 1M" ("varies by model"), Sonnet and Haiku only | 1M on the newest models; 500K on Fable 5, Opus 4.8/4.7/4.6 and Sonnet 4.6; 200K for any other model              | documented [A1][A2]. Conflict: the help article covers paid plans only, and the Free usage article returned 404, so the Free window rests on the pricing page alone |
| Gemini     | No AI plan: 32K tokens                                              | AI Plus 128K; AI Pro and AI Ultra 1M                                                                             | documented [G1][G2]                                                                                                                                                 |
| Grok       | unknown                                                             | unknown. Plans: Free, Plus, Premium, Super, Ultra; no window stated                                              | unknown [X1][X2]. Third-party sites say 128K, so it is left out                                                                                                     |
| Perplexity | unknown                                                             | unknown                                                                                                          | unknown [P1][P2]                                                                                                                                                    |

## 2. What happens when a chat is full

| Product                   | Behaviour                                                                                                                                                                             | Wording and buttons                                                                                                                                                                                                                                                                                                                                                                                                   | Paid plans                                                                                                                                                        | Link back                                                                                                                                 | Status, source                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ChatGPT Free              | Blocks the chat. A card offers a fresh chat seeded with a summary, or an upgrade to keep going in the same chat                                                                       | Help: notice names "Context window full" or "Chat memory full"; "One version of the Context window full notice offers New chat to start with a summary, or Upgrade to Plus to continue here." Owner capture: "Context window full. Start a new chat with an automatic summary of this conversation, or upgrade to continue here with more context available in every chat." with **New chat** and **Upgrade to Plus** | Help: "'You've reached the maximum length for this conversation' applies to one chat, even on a paid plan." Whether paid plans get the summary card is not stated | Owner capture: the new chat is headed "Continued from <original title>", linking to the original. The help article describes no link back | Help text documented [O2]. Card text and link back observed in the owner's screenshot relayed in the brief (dated 2026-12-05 there), not re-seen today. Paid card: unknown |
| ChatGPT, other paths      | Branch from an earlier reply ("Branch in new chat" / "Open new branch") or start a new chat and paste                                                                                 | as quoted                                                                                                                                                                                                                                                                                                                                                                                                             | all plans                                                                                                                                                         | A branch shows "Branch · <title>" with a "Continued from" divider                                                                         | documented [O2]; observed in the 2026-12-01 note. This is a separate feature from the summary card                                                                         |
| Claude, paid              | Summarises earlier messages automatically and keeps going in the same chat. While it runs, the chat shows "organizing its thoughts". The full history stays readable                  | "When your conversation approaches the context window limit, Claude summarizes earlier messages to make room for new content." The error when a message cannot fit: "Your message will exceed the length limit for this chat. Try attaching fewer or smaller files or starting a new conversation." No buttons are documented                                                                                         | Paid plans with code execution on. "Longer conversations that trigger automatic context management use more of your usage limit."                                 | None needed: same chat                                                                                                                    | documented [A2][A3][A4]                                                                                                                                                    |
| Claude Free               | One article ties automatic summarising to "paid plans", another to "users with code execution enabled"                                                                                | as above                                                                                                                                                                                                                                                                                                                                                                                                              | n/a                                                                                                                                                               | n/a                                                                                                                                       | conflict between [A2] and [A4]. Free behaviour unknown                                                                                                                     |
| Gemini                    | No notice is documented. The help center says that past the window, answers may leave out part of the content or miss details, and advises a new chat for a new topic                 | none documented                                                                                                                                                                                                                                                                                                                                                                                                       | same on all plans; only the window size differs                                                                                                                   | none                                                                                                                                      | documented [G1]. That this amounts to silent truncation is inferred                                                                                                        |
| Grok                      | Chat behaviour unknown. The FAQ says very long files may be summarised or read in sections                                                                                            | none found                                                                                                                                                                                                                                                                                                                                                                                                            | unknown                                                                                                                                                           | unknown                                                                                                                                   | documented for files only [X1]                                                                                                                                             |
| Perplexity Computer       | Detects a long conversation and shows an inline, non-blocking choice: keep the full context for richer detail, or let Computer summarise and continue "at lower cost". Web and mobile | wording paraphrased from the changelog                                                                                                                                                                                                                                                                                                                                                                                | plans not named                                                                                                                                                   | same thread                                                                                                                               | documented [P3] (changelog dated 03/26/26)                                                                                                                                 |
| Perplexity Ask (Sessions) | "automatically handle context management even as conversations grow longer". No limit or summary is described                                                                         | none                                                                                                                                                                                                                                                                                                                                                                                                                  | unknown                                                                                                                                                           | n/a                                                                                                                                       | documented [P1] (page undated)                                                                                                                                             |

## 3. Other cost-bounding patterns

| Pattern                          | ChatGPT                                                                                                                                                                   | Claude                                                                                                     | Gemini                                                                                         | Grok                                                                                                                         | Perplexity                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Smaller window on cheaper plans  | Free 27K, Go and Plus 54K, Pro 128K on Instant [O1]                                                                                                                       | Same window on every paid plan; 200K on older models [A2]                                                  | 32K, 128K, then 1M by plan [G1]                                                                | unknown                                                                                                                      | unknown                                                                                 |
| Reasoning effort by plan         | Free and Go: Instant and Think only. Plus: Medium and High. Pro, Business and Enterprise add Extra High and Pro [O3]                                                      | "Higher effort uses more tokens"; turning thinking off saves usage. No per-plan cap found [A4]             | unknown                                                                                        | unknown                                                                                                                      | Mode and model choice need a paid plan [P1]                                             |
| Model fallback after a limit     | Pro $200 moves to a Thinking model at Medium effort after the Pro model's weekly limit. Pro $100 has one shared allowance. Free is told "when you can try again" [O3][O4] | Paid plans can carry on with usage credits ("continuing with usage credits") [A3]                          | Subscribers can "continue your conversation with Flash-Lite"; credits on AI Pro and Ultra [G1] | Paid features pause at the weekly limit; extra credits at standard rates; 720p video drops to 480p after the plan's cap [X1] | unknown                                                                                 |
| Per-file size                    | 512 MB; text files 2M tokens; sheets about 50 MB; images 20 MB [O5]                                                                                                       | Chat 500 MB; project files 30 MB; PDFs 1,000 pages, visuals only up to 100 [A5]                            | 100 MB; video 2 GB [G2]                                                                        | 150 MB [X1]                                                                                                                  | Projects 100 MB (all plans); Enterprise sessions 50 MB, Computer 200 MB [P4]            |
| File count and rate              | Free 3 uploads a day; paid 80 per 3 hours; projects hold 5 files on Free, 25 on Go and Plus, 40 on Pro and above [O5]                                                     | 20 files per chat; project size bounded by the window [A5]                                                 | 10 files per prompt; more on Pro and Ultra (no number) [G2]                                    | About 100 at once on web, 20 on Android [X1]                                                                                 | Projects 10,000 files and 5 GB; Enterprise 30 per upload and 100 or 1,000 a week [P4]   |
| Audio and video length           | Audio not on Free [O5]                                                                                                                                                    | unknown                                                                                                    | Video 5 min standard vs 1 h on Pro and Ultra; audio 10 min vs 3 h [G2]                         | unknown                                                                                                                      | unknown                                                                                 |
| Storage                          | Free 512 MB, Plus 20 GB (observed 2026-12-01); 25 GB per user cap [O5]                                                                                                    | unknown                                                                                                    | Separate history storage limit; new attachments blocked when full [G2]                         | unknown                                                                                                                      | Enterprise session files deleted after 7 days [P4]                                      |
| Memory carried as a summary      | Generated "Memory summary"; Free memory "Limited" (observed 2026-12-01; [O1])                                                                                             | Project summaries and memory carry context into new chats on paid plans [A6]                               | Past chats can be summarised (2025-02-12 release note [G3])                                    | Memory summary editable in Settings (search result only, not fetched)                                                        | Projects keep instructions and files outside the thread; Brain memory for Computer [P5] |
| Advice that long chats cost more | Long messages fill the window sooner; no fixed message count [O4]                                                                                                         | Conversation length, model, effort and tools all count; project content is cached and counts less [A4][A6] | Long chats re-read history and cost more; new chat per topic [G1]                              | n/a                                                                                                                          | New thread per task (blog) [P5]                                                         |

## 4. Long-context pricing in the AGI catalog

Some models in the catalog charge a higher rate for a request whose input passes a model-specific
length. Two of the models Free can reach have such a band, and so do models on Basic, Premium and
Max. The per-model table (the length where the band starts, what changes past it, and the lowest
plan that reaches the model) is held privately outside the repository, because this repository
carries no vendor price rates (decision D-2026-12-02-18). The catalog rows
(`inputTokenPricingTiers` and `pricingNote` in `packages/contracts/types/src/models.json`) remain
the source for any current figure. A price band is chosen by a request's total input tokens, and
whether the band's rate applies to the whole request is stated per row in its `pricingNote`.
Several models on every paid plan have no band at all.

**What AGI already does about the bands (read from code and tests, not run):**

- Auto on paid plans already avoids the everyday model's band. In `packages/ai/routing/src/auto.ts`,
  `priceTierBackup` takes a prompt that would cross the band and gives it to the slot's declared
  backup, if that backup stays at its base rate, fits the prompt and costs less. The routing
  policy (`packages/ai/model-registry/catalog/routing-policies.json`, `slotBackups`) declares
  backups only for `workhorse_general` and `coding_fast`.
  `packages/ai/routing/src/__tests__/everyday-routing.test.ts` expects the paid tiers to move a
  prompt one token past the band to a flat-priced backup. It also expects them to stay on the
  everyday model when a warm cache keeps it cheaper. The test notes that the backup's direct route
  is held until it is qualified.
- Free routes to its own slots: `free_workhorse`, `free_workhorse_fast`, `fast_anthropic` and
  `fast_qwen`. `slotBackups` has no entry for them, so a long Free prompt stays on its model past
  the band. This is inferred from the policy file; the test covers paid tiers only.
- No per-plan context cap was found in the catalog or the routing policy. The leaders' Free windows
  are 27K (ChatGPT Instant) and 32K (Gemini). AGI's Free models offer 1M or more.
- `packages/ai/agent-core/src/context.ts` defaults to a warning at 70% and compaction at 80% of
  `contextWindowTokens`. If a caller passes the model's full window, compaction starts far above
  these bands. Callers were not traced, so this is unverified.

**Possible catalog drift, for the catalog owner.** The catalog row for the Grok model with the 500K window cites docs.x.ai for
its window and where its band starts. The Grok Build model page [X3] shows different numbers for the
window, and its threshold renders blank. This is not settled; re-read docs.x.ai.

## 5. Conflicts and unknowns

- Claude Free window: the pricing page says "Up to 1M" for every plan. The help article covers
  paid plans only. The Free usage article (8602283) and the prompt-length article (7996856)
  return 404.
- Claude automatic summarising: [A2] and [A3] say paid plans; [A4] says users with code execution
  enabled, with no plan named.
- ChatGPT Free model name: the Free FAQ and the models article name the Luna model by a different
  version number than the 2026-12-01 pricing read.
- ChatGPT paid plans: whether they ever see the summary card, and what the maximum-length notice
  offers.
- Grok and Perplexity consumer windows and full-chat behaviour.
- Grok plans: grok.com/pricing lists Free, Plus $8, Premium $30, Super $100 and Ultra $200, while a
  search snippet of x.ai/pricing says "SuperGrok $30". x.ai returned 403.

## 6. Gaps against AGI, by user impact

Taken from the recorded traces. Their verification status is shown as recorded.

1. **No context-full card or new chat with a summary on web** (CAP-context-management-03, WP57,
   verification "not verified"). Web does have server compaction with a visible marker, recorded
   2026-11-24 in `knowledge-base/50-competitors/context-management.md`. What is missing is the
   notice and the summary-and-continue card for a chat that still cannot fit. ChatGPT Free shows a
   two-button card; Claude's paid plans summarise in the same chat.
2. **Free has no window cap and no price-band backup** (section 4, inferred from the catalog and
   routing policy; runtime not traced). The leaders limit Free by window size (27K, 32K). The
   catalog sets no plan cap. Two Free models charge more past a long input length (Haiku and Luna),
   and Free's slots declare no flat-priced backup. Paid Auto already has one.
3. **Mobile's fresh chat carries no summary** (CAP-context-management-03, -02: "code inspected
   only"). ChatGPT's continuation carries one and links back.
4. **No link back from a continued chat** in any AGI surface: unknown, not traced.
5. **Window size per model or plan is not shown** in the web and mobile pickers
   (CAP-context-management-01, "not verified"). ChatGPT and Gemini publish it per plan.

The open product choice in `knowledge-base/10-requirements/open-product-choices.md` asks whether
an AGI context-full notice may mention an upgrade, given that a model sets the window. Section 1
adds a fact for that choice: ChatGPT and Gemini set the window by plan, so ChatGPT's Upgrade is
backed by a real larger window.

## Sources (all accessed 2026-12-04)

- [O1] https://chatgpt.com/pricing (no date on page)
- [O2] https://help.openai.com/en/articles/20001639-why-does-chatgpt-say-context-window-full-or-chat-memory-full ("6 hours ago")
- [O3] https://help.openai.com/en/articles/20001354 (the article on models in ChatGPT; "Updated: yesterday")
- [O4] https://help.openai.com/en/articles/9275245-chatgpt-free-tier-faq ("yesterday")
- [O5] https://help.openai.com/en/articles/8555545-file-uploads-faq ("1 hour ago")
- [A1] https://claude.com/pricing (no date on page)
- [A2] https://support.claude.com/en/articles/8606394-how-large-is-the-context-window-on-paid-claude-plans ("over 3 weeks ago")
- [A3] https://support.claude.com/en/articles/12466728-troubleshoot-claude-error-messages (2026-10-30)
- [A4] https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work (2026-11-04)
- [A5] https://support.claude.com/en/articles/8241126-upload-files-to-claude ("Updated today")
- [A6] https://support.claude.com/en/articles/9797557-usage-limit-best-practices (2026-10-30)
- [G1] https://support.google.com/gemini/answer/16275805 (no date on page)
- [G2] https://support.google.com/gemini/answer/14903178 (no date on page)
- [G3] https://gemini.google/release-notes/ (entry 2025-02-12; 2026 entries not reached in the fetch)
- [X1] https://docs.grok.com/grok/faq (weekly pool "rolling out in June 2026")
- [X2] https://grok.com/pricing (no date on page)
- [X3] https://docs.grok.com/build/agents-window/models (the model page for the 500K-window Grok model; no date on page)
- [P1] https://www.perplexity.ai/help-center/en/articles/10354769-what-is-a-thread (undated)
- [P2] https://www.perplexity.ai/hub/blog/context-window (search result only)
- [P3] https://www.perplexity.ai/changelog/what-we-shipped--march-27-2026 (entry 2026-03-26)
- [P4] https://www.perplexity.ai/help-center/en/articles/12009761-enterprise-file-limits (undated)
- [P5] https://www.perplexity.ai/hub/blog/context-compaction (2026-11-25)

Could not be read by a fetch tool: x.ai/grok (403); grok.com/plans and grok.com/release-notes
(the page rendered empty); x.ai/pricing (not fetched); support.claude.com articles 8602283 and
7996856 (404); claude.com/changelog page 2 (not reached). A real browser can capture them.
