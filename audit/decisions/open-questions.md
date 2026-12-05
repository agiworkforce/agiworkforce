# Open questions

Questions the code cannot settle, grouped by the document that raised them.
Each needs a product, architecture or founder answer before the work that
depends on it can claim to be finished. Record each answer under
`docs/decisions/`, update the source document, remove the entry here, and
delete this file when none are left.

Founder-only actions (accounts, credentials, contracts) are in
[`founder-actions.md`](founder-actions.md), and product calls already put to
the founder are in [`founder-decisions.md`](founder-decisions.md).

Classify a new item before adding it here: founder business decision, founder
account or contract action, legal or compliance review, engineering decision,
delegated product-design decision, missing implementation, missing verification,
or external dependency. Only the first and third belong in this file; engineering
and product-design decisions are made and recorded under `docs/decisions/`,
missing work goes to `registers/capability-gaps.csv` or `registers/known-flaws.md`,
and account actions to `founder-actions.md`
(`docs/decisions/2026-11-28-founder-decisions.md`, D-2026-11-28-00).

Every question this file held was answered on 2026-11-28 in that record; the
work those answers create is CAP-070 to CAP-096 in
`registers/capability-gaps.csv`. The questions below came from the program of
2026-11-28 to 2026-11-30; the instructions the founder gave in it are recorded
in `docs/decisions/2026-11-30-recorded-founder-instructions.md`.

## From the 2026-11-28 to 2026-11-30 program

Founder business decisions:

1. **Organization policy over a member's own plan.** Admission now binds a
   member's personal-scope use to the policy of the organization whose seat
   funds it. Should a member who also pays for their own plan be bound by the
   organization's policy when they use that plan?
2. **A failed tool turn's partial output.** A tool turn that fails after output
   bills the partial output; a plain stream that fails after output bills
   nothing. Which is right (`BILLING-FAILED-TOOL-TURN-BILLS-PARTIAL-01`)?
3. **Voice standby.** A live voice call now drops to standby after 10 seconds
   of silence and ends after 5 minutes of standby, with a notice; both are
   settings. Confirm those defaults, and whether standby seconds are charged
   at the standby rate the provider reports or, as now, at the active rate.
4. **Effort carried between chats.** Changing effort in a new chat's composer
   becomes the default for later chats, as in ChatGPT, so a top effort chosen
   on one model carries to a costlier one (E2E-86). Keep it sticky, or keep it
   per chat?
5. **Usage promotions for Enterprise.** The tests now expect Enterprise
   accounts to be eligible for usage promotions. Confirm.
6. **Export contents.** The account data export now covers the tables added by
   migrations 0436 to 0441 as engineering chose (commit `2389079084`). Confirm
   what each includes.
7. **Routes below fp8.** GLM-5.3, GLM-5.3 Flash and MiniMax M3.1 Flash are
   served on managed routes below fp8 with no eval showing parity
   (`POLICY-SUB-FP8-MANAGED-ROUTES-01`). Keep them on, or hold them until an
   eval passes?
8. **Two unmapped plan keys.** Migration 0442 does not rewrite `max_plus` or
   `max+`, because no catalog said whether they were Max or Ultra; any row
   holding one is refused until a person decides which plan it is.

Legal and compliance review, each pending counsel review:

9. **Qwen through Alibaba Cloud's own service** (`POLICY-QWEN-LEGAL-PENDING-01`).
10. **The developers' own APIs** of DeepSeek, Moonshot, Zhipu and MiniMax,
    refused for managed traffic by the operator jurisdiction recorded in
    `packages/ai/model-registry/catalog/provider-governance.json`, and
    Alibaba's (item 9): whether any of them may serve managed traffic.
11. **Whether the legal exclusion list also applies to BYOK traffic.**
12. **Notice to customers when a subprocessor changes.**
13. **Retention of a cloud computer agent's paused machine after a
    downgrade** (`docs/specs/cloud-computer-agent/README.md`).

## From the Free launch branch of 2026-12-04

Two Free plan cells in `docs/product/definition.md` are lead decisions of
2026-12-04, recorded as E34 (Free has 5 projects) and E35 (Free includes Chrome
Cloud chat) in `docs/decisions/2026-12-04-engineering-decisions.md`. They are
not open; the questions below are.

Founder business decisions:

14. **Free usage screen on a build that sells nothing.** R-05 says a Free
    usage screen shows only Upgrade. Mobile v1 sells nothing in the app
    (`nativePurchases: false`), so its Free usage screen shows the plan and
    when its usage resets, with no Upgrade. How does R-05 apply to such a
    build (`docs/product/commercial.md`, Free Plan)?
15. **Video offer on Free.** Free has no images (D-2026-12-01-05), so the
    provider-funded image offer must not reach Free accounts. Should the
    provider-funded video offer reach Free accounts
    (`docs/product/definition.md`, plan table notes)?
16. **Paid plan project limits.** `docs/product/definition.md` keeps the
    2026-07-18 lock of 5 projects on Basic and 25 on Premium and Team, while
    the billing catalog sets no project limit on any paid plan. Which is
    intended (also asked in `knowledge-base/10-requirements/open-product-choices.md`,
    Projects)?
17. **Chrome on Basic.** The plan table keeps Basic without managed developer
    surfaces, while the billing catalog counts Chrome as Cloud chat on every
    plan, so Basic gets Chrome Cloud chat. Which is intended?
18. **Cloud in the CLI and VS Code on Free.** E35 rests on the founder's
    instruction of 2026-12-03 that no surface is held back for paid users, but
    the billing catalog keeps `developer_surfaces` (Cloud in the CLI and VS
    Code) at Premium and up, and the server refuses Free with a 403. Options:
    (A) keep it at Premium and up, today's behaviour and the owner minimum of
    2026-11-22, at no added cost; (B) open it to Free under Free's usage
    windows, which adds recurring inference cost against the shared daily stop
    (coding agents use far more per turn) and needs catalog and CLI paywall
    changes; (C) a narrow Free allowance, developer-surface chat without agent
    tools. Until it is answered, `docs/product/commercial.md` (Free On Each
    Surface) states what the server enforces, option A.
