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

9. **Qwen through Alibaba Cloud's own service** (`POLICY-QWEN-LEGAL-PENDING-01`). The owner let one
   closed model through to its US region (D-2026-12-22-02); the legal question itself stays open.
10. **The developers' own APIs** of DeepSeek, Moonshot, Zhipu and MiniMax,
    refused for managed traffic by the operator jurisdiction recorded in
    `packages/ai/model-registry/catalog/provider-governance.json`, and
    Alibaba's (item 9): whether any of them may serve managed traffic. The owner let Z.ai serve its
    one closed GLM model (D-2026-12-22-02); the legal question itself stays open.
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

## From the documentation program of 2026-12-05

Each question below came from a documentation lane and was checked against its source and against
`founder-actions.md`, `founder-decisions.md` and the decision records before it was filed here.

Founder business decisions:

19. **A paid database plan before launch.** Production runs on Neon's Free plan, which stopped
    production once on 2026-11-30 (HTTP 402, `/api/health` 503 until the monthly reset) with no
    launch traffic (LR-03 in `audit/registers/launch-risks.md`). Options: (A) move to a paid plan
    before the launch target, a new monthly cost that removes the allowance stop; (B) stay on Free
    and measure the October savings for a week first, then decide, which costs nothing now but
    risks a second stop if launch traffic arrives first; (C) stay on Free through launch and accept
    that every signed-in surface stops if the allowance runs out.
20. **Free shared-stop abuse.** A handful of Free accounts can empty the shared daily Free stop and
    refuse Free to everyone until it resets; 0463 (applied) caps one hold but does not close it
    (`BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01`, LR-01). Options: (A) accept the hold cap alone,
    no added cost, with the risk that a few heavy accounts pause Free for a day; (B) turn on the
    per-network cap at launch, engineering work that can also refuse people who share one network
    (offices, universities); (C) add a per-account limit across reservation types, engineering
    work that refuses more heavy users. Related: item 43 of `founder-decisions.md` (the per-account
    daily share).
21. **When 2027-01-01 becomes a public date.** It is the founder's internal target for the Free
    launch on six surfaces; the site says "Release date to be announced" (`docs/runbooks/public-launch.md`,
    Dates and what they mean). Options: (A) announce it now, which lets marketing plan but makes a
    slip public; (B) announce once the launch gates close, later notice for press and partners;
    (C) launch without a pre-announced date, no slip risk and no build-up.
22. **Free evidence on released builds.** On 2026-12-04 the founder limited Free checks to local
    builds, but the Free gate in `docs/product/requirements.md` section 23.4 needs a Free record on
    the released build or in production, so no gate line can close (`docs/runbooks/public-launch.md`).
    Options: (A) allow Free checks on the released builds and production with seeded test accounts,
    a small inference cost and real-data care; (B) allow them on a preview deployment only, cheaper
    and safer but not the shipped build; (C) keep local builds only and accept that the gate closes
    on local evidence.
23. **Provider spend for tests, evals and demo recordings.** Four requests share one answer: the
    weekly `live-quality` eval would bill provider tokens on a schedule nobody triggers once its key
    is funded (`.github/workflows/evals.yml`; founder action "[CI] Funded `ANTHROPIC_API_KEY` secret
    for the scheduled quality evals"; it fails without a key today); Free Auto routes to OpenAI, which testing may not spend on, so it
    has never been driven; marketing's OpenAI-only takes (`docs/marketing/README.md`, Founder
    approval list, item 2); and a live run of the cookbook samples, which have never run end to end.
    Options: (A) no spend: evals run only on demand, Free Auto stays unchecked, takes are re-shot on
    Anthropic models and the cookbook ships statically checked; (B) a small capped monthly allowance
    on Anthropic only; (C) a capped allowance that includes OpenAI, the only way to check Free Auto
    before launch.
24. **Restore drill cadence.** D-2026-12-03-02 settled that no backup branch is taken before a
    production migration, so recovery rests on Neon's point-in-time restore window. The restore
    drill has run once (2026-09-19) and has no cadence. Options: (A) a monthly drill, a few
    minutes of database compute each time; (B) a drill before launch and then quarterly;
    (C) no scheduled drill, accepting an untested recovery path.
25. **Enterprise motion and pilot terms.** Who sells to enterprises, through which contact route,
    and is anything offered before the enterprise controls exist (`docs/product/definition.md`);
    and how is a pilot priced and approved (`docs/product/enterprise-readiness.md`)? Options: (A) no
    enterprise offer until the controls in `commercial.md` "Enterprise Path" exist, no cost and no
    early revenue; (B) founder-led pilots only, unpaid, which cost inference and support time and
    must not promise controls that are not built; (C) paid pilots credited against a later
    contract, which need a signed order form and the invoice billing path that is not yet live.
26. **Paid acquisition at launch.** Is any paid acquisition approved for the launch? The validation
    plan includes no ad spend (`audit/plan/first-customer-validation.md`). Options: (A) organic only,
    no cost; (B) a capped launch budget, a new recurring cost that should wait until the Free stop
    and throughput risks (LR-01, LR-02) are settled.
27. **The Fast mode pill's costlier tier.** On paid plans the pill, now labelled Fast mode, asks
    Anthropic for its faster, costlier tier and bills it to usage credits
    (`docs/architecture/model-selection.md`, gap 12), while D-2026-11-28-14 says Fast never implies
    a provider's premium tier. The picker's own Fast row (D-2026-12-02-25) is the economy routing
    choice and costs nothing extra. Options: (A) keep the pill as an explicit, labelled choice
    billed to credits, as Claude does, and amend the decision; (B) give the pill a name with no
    "Fast" in it; (C) remove it.
28. **Repricing at or before launch.** Is any price change planned? D-2026-12-02-21 makes a price
    change take effect only at renewal with notice by email and in the product, so yes makes the
    subscriber notice work (CM-08 and CM-12 in `docs/compliance/compliance-matrix.md`) launch-blocking;
    no keeps it after launch.
29. **Outside funding.** Is there any outside funding, investor or accelerator relationship, or a
    plan for one? It decides which startup programs and vendor tiers the company can use. Options:
    (A) stay self-funded, no dilution, and vendor startup tiers that require an investor stay
    closed; (B) apply to an accelerator, which may first need the company converted to a
    corporation, a legal and tax cost; (C) raise from investors, dilution and reporting duties in
    exchange for runway and those vendor tiers.

Legal and compliance review:

30. **EEA and UK at launch without a representative, and the rows that need outside review.** No EU
    or UK representative is appointed and counsel's Article 27 ruling is open (`founder-actions.md`,
    counsel entries). Options: (A) keep sign-up open and accept the risk in writing; (B) pay for a
    representative service, a recurring cost; (C) close sign-up there until one exists. The same
    choice, accept in writing on the leading products' published practice or pay for counsel on a
    named subset, applies to every row marked "requires external professional review" in
    `docs/compliance/compliance-matrix.md` (CM-01 to CM-03, CM-05 to CM-07, CM-13, CM-14).
31. **Company size and accessibility conformance.** Headcount, turnover and small-business status
    decide whether the European Accessibility Act's microenterprise exemption and several US state
    thresholds apply (CM-05, CM-09); the figures belong in the private archive, not here. Separately,
    will enterprise or public-sector sales need a VPAT conformance report? Options: (A) a
    self-assessed report from step 5 of `docs/compliance/accessibility.md`, no cost; (B) a paid
    third-party audit, stronger for procurement.

Founder business decisions, from the visual QA of 2026-12-06:

32. **Computer use on Free.** Free's Desktop shows an "Any app" computer-use switch that it can turn
    on, while Claude offers computer use on paid individual plans only (Claude help page, read
    2026-11-19, `docs/research/desktop-leaders-2026-11-19.md`) and `docs/product/commercial.md` does not
    list it among the things Free lacks. Options: (A) paid-only, Upgrade on Free, no added cost and
    the leaders' practice; (B) keep it on Free on a Local model or the person's own key only, no
    managed inference cost but a Free surface that can act on the whole machine; (C) keep it on Free
    on managed models, which adds recurring inference cost for the longest and costliest turns.

## From the security fix program of 2026-12-05

Item 38 (refund wording for seated Team charges) is closed: `apps/web/app/refund-policy/page.tsx` now says a person settles those refunds within 14 days (commit `e520c80d94`, read on origin/main 2026-12-12). Numbers are not reused, because other documents cite them.

The fixes of this program changed behaviour in the places below. Each needs an
answer before the work that depends on it can claim to be finished.

Founder business decisions:

33. **Screen steps under the trifecta (S-F62).** On the cloud computer, opening
    an address nobody showed now asks once outside content and a private source
    are both in the run, but typed text and the other screen steps still run
    unasked (`docs/security/security.md`, 1.1 and 1.1e). Should screen steps such
    as typing escalate under the trifecta? A screenshot is both untrusted and
    private, so escalating every step after the first capture would ask on every
    click; the page reading already asks before submissions, sends and payments.
    The rule stays as it is until this is answered.
34. **Remote Control from a plain browser.** The pairing claim is now refused
    for a client that cannot name a registered device (`apps/web/app/api/pair/claim/route.ts`),
    and `DEVICE_SURFACES` has no `web` entry
    (`packages/contracts/cloud-contracts/src/device-registry.ts`), so
    `apps/web/features/remote-dispatch/lib/remote-dispatch-client.ts` is refused
    until one exists. Remote Control is Coming soon, so no released user is
    affected. Options: (A) add a `web` device surface and a browser heartbeat, so a
    browser registers like every other device and a revoked sign-in reaches it; (B)
    have the relay store the claiming identity session in the pairing, with no
    registry entry, at the cost of the relay holding a session identifier.
35. **Railway relay proxy settings.** The signaling relay refuses to start in
    production until `TRUST_PROXY` is declared `true` or `false`
    (`services/signaling-server/src/client-ip.ts`). Fly declares `true` with
    `TRUSTED_PROXY_HOPS=2` (`fly.toml`). Railway does not publish which header
    carries the client address or how many proxies write it, so `services/signaling-server/railway.toml`
    declares nothing and a Railway deploy will not start. Before any Railway
    deploy, the value and the hop count must be measured on the live service and
    declared; a guessed count would give every client one shared limit. Is a
    Railway relay still planned?
36. **App Lock reset on a phone with a device lock (F071-12).** The reset now
    erases Local data, signs out and restarts the app at setup, so someone who
    cannot unlock App Lock loses their Local chats; a phone with no device lock
    keeps them
    (`apps/mobile/app/_layout.tsx`). This is the stricter promise, chosen so a
    person holding only the unlocked phone cannot read Local data. Confirm it, or
    choose the looser reset that keeps Local chats.
37. **Live-voice billing after the fix (S-F88).** Settlement now charges at least
    the backend's allowance for the seconds billed, because the tab's backend
    usage report is untrusted and the sweep has none
    (`apps/web/app/api/voice/live/sessions/lib/voice-session-settlement.ts`).
    A session that used less than the allowance is billed more than before, still
    never above what it reserved. Confirm the allowance as the floor, or set a
    lower one.

Legal and compliance review:

39. **Code proxy calls that settle above their hold (S-F71).** A Code session
    provider-proxy call whose real cost exceeds its reservation has the
    settlement refused (`settlement_refused_above_hold` in
    `apps/web/lib/services/managed-usage-request-service.ts`), and the
    difference is absorbed, so such a call is under-billed
    (`WEB-CODE-PROXY-OVER-HOLD-SHORTFALL-01` in `audit/registers/known-flaws.md`).
    The fixes of this program made holds larger for referenced context, images
    and hosted search, but did not change the settlement. Options: (A) keep
    absorbing the excess, which is today's behaviour; (B) settle the excess
    against the person's balance and show it as its own visible line.

## From the support ecosystem branch of 2026-12-13

Legal and compliance review:

40. **A published archive entry for each runtime refund-policy change.** The
    unused-purchase refund window, the refunds per account and the automatic
    refund ceiling are governed settings (D-2026-12-13-05), and `/refund-policy`
    states them as currently set, dated by the later of its text revision and the
    last change to one of them (`readRefundPolicyChangedAt` in
    `apps/web/lib/services/billing-refund-service.ts`). The settings audit record
    (actor, time, old and new value) is the version history of those changes;
    the repository archive of policy text
    (`docs/compliance/policy-versions.json`, `content/legal/policy-archive/`)
    captures only text revisions, so a reader of the archive cannot see a runtime
    change. Options: (A) the audit record suffices (today's behaviour); (B) each
    change of one of these settings also adds a published archive entry.

## From the MCP runtime upgrade of 2026-12-19

Founder business decisions:

41. **A model turn started by a finished background task.** When a connector
    tool call that ran as an MCP background task finishes after its chat turn
    ended, the host retrieves and stores the result and hands it to the
    conversation's next turn (`docs/specs/mcp-runtime-upgrade/README.md`,
    `apps/web/lib/connectors/mcp-background-tasks.ts`). It does not start a
    model turn by itself, because that turn is paid for with nobody present.
    Options: (A) keep today's behaviour, the default until this is answered;
    (B) start a turn when a result arrives, within the person's plan and with a
    notification, at the cost of model spend the person did not ask for in that
    moment.

42. **Google data that arrives through another vendor's connector.** Notion's
    hosted MCP server documents that `notion-fetch` opens results from a
    workspace's connected sources, Gmail and Google Drive among them, by id or
    address, through that person's own Notion connection
    (developers.notion.com, tools reference, read 2026-12-20). Such content
    reaches a turn under the `notion` connector id, so the rules keyed on
    Google connector ids (Code Mode's exclusion, the Google-routed turn hold in
    `docs/security/security.md`) do not see it. The data is fetched under
    Notion's integration and Notion's Google verification, not this product's
    Google OAuth client. Options: (A) treat it as the vendor's data, today's
    behaviour, with `notion-fetch` already asking once outside content and a
    private source are in reach; (B) apply the Google user data handling to any
    connector result whose source the vendor labels as Gmail or Drive.
