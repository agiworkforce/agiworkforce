# Current Decisions

Status: Current
Owner: Founder + platform lead
Last reviewed: 2026-12-12
Last updated: 2026-12-19

This is the conflict-resolution index for current product and architecture decisions. It is intentionally shorter than the archived PRD corpus.

## Decision Sources

Which source answers which question is settled by `AGENTS.md` section 2, not by a list here;
agents find the owner for a question through `docs/agent-context/README.md`.

Dated decision records in this folder (each is a record of what was decided on
its date; a later record or the code can supersede it):

- `0001-guardian-architecture.md`
- `2026-07-30-enterprise-local-verifier-retention.md`
- `2026-09-04-region-neutral-data-residency.md` (its US-only managed inference for ordinary users superseded by `2026-11-30-recorded-founder-instructions.md`, D-2026-11-30-02)
- `2026-09-05-living-decision-model.md`
- `2026-09-10-managed-gateway-routes.md` (decided by `2026-09-15-founder-decisions.md`)
- `2026-09-15-founder-decisions.md`
- `2026-09-27-founder-decisions.md`
- `2026-11-10-founder-decisions.md`
- `2026-11-12-founder-decisions.md`
- `2026-11-13-founder-decisions.md`
- `2026-11-27-founder-decisions.md`
- `2026-11-28-founder-decisions.md`
- `2026-11-28-basic-price-8-usd.md` (regional parts superseded by `2026-11-28-global-usd-catalog.md`)
- `2026-11-28-global-usd-catalog.md`
- `2026-11-28-recorded-founder-instructions.md`
- `2026-11-30-recorded-founder-instructions.md`
- `2026-12-01-free-and-plan-limits.md`
- `2026-12-02-founder-decisions.md`
- `2026-12-04-founder-decisions.md` (D-2026-12-04-01: the cookie banner floats over the page; D-2026-12-04-02: the phone's Settings is a short list on ChatGPT's current plan)
- `2026-12-02-engineering-decisions.md` (E29 supersedes the default clause of D-2026-09-15-01)
- `2026-12-03-founder-decisions.md` (D-2026-12-03-01: Upgrade shows the paid plans above the user's plan, in words; D-2026-12-03-02: no Neon backup branch before a production migration)
- `2026-12-04-engineering-decisions.md` (E33-E43: CLI never-run floor is best-effort, Free projects and Chrome, consent-first analytics, scheduled checks fail when unmeasured, context cap per plan with New chat and a summary, agent-context indexes rendered and not committed, Chrome Free has no browser tools, Chrome near-limit notice offers View usage, the AGI Code editor tab name, the signed-out AGI Code panel)
- `2026-12-07-founder-decisions.md` (D-2026-12-07-01: a Free chat follows the model's long-context price step and offers a new chat from four fifths of its budget; amends E38)
- `2026-12-07-email-card-connect.md` (D-2026-12-07-02: the email draft card says Connect with Open in mail app beside it, and says connecting is coming soon while no mail connector is released)
- `2026-12-07-inline-connector-connect.md` (D-2026-12-07-03: a chat offers Connect inline for any connector a request needs and carries on once connected; supersedes D-2026-09-28-24)
- `2026-12-07-skills-and-connectors-on-every-plan.md` (D-2026-12-07-04: skills, connectors and Word, Excel, PowerPoint and PDF files on every plan, Free included, with usage as the meter; D-2026-12-07-05: Free keeps no Deep Research, no image generation, no mid-tier model, and its monthly usage window)
- `2026-12-08-ads-pilot-built-switched-off.md` (D-2026-12-08-01 to 04: the ads mechanism is built with every switch off, we serve every ad ourselves, web and desktop only, no public text changes; spec in `docs/specs/ads-pilot/`)
- `2026-12-09-one-plugins-entry-and-wider-settings.md` (D-2026-12-09-05 to 09, 14: one Plugins entry holds skills, connectors and plugins in Settings, a single Browse plugins directory, every old address kept, the web settings window 1024 px wide; the web rail is twelve entries in three groups with Help as a link)
- `2026-12-09-two-month-shutdown-window.md` (D-2026-12-09-01: a model with a published shutdown within two calendar months leaves now; narrows D-2026-11-30-12)
- `2026-12-09-workspace-memory-per-member.md` (D-2026-12-09-02 to 04: a workspace with no policy restricts nothing, a member's memory switch is per workspace and starts off, a member who is not in the workspace reads it closed on every handle, and their stored switches go when the membership ends; supersedes migration 0164's "off until an admin enables it")
- `2026-12-09-extension-all-sites-at-install.md` (D-2026-12-09-10 to 13: the Chrome extension holds every http and https site as a required permission from install, nothing is read before the first-run Continue, what still asks and what the agent never does, and the update test that gates the release)
- `2026-12-20-google-connectors-before-verification.md` (D-2026-12-20-01: Gmail, Google Calendar, Google Drive and Google Contacts stay offered before Google verifies the app, behind a gate that stops new Google accounts at a configured limit below Google's cap of 100)
- `2026-12-20-self-registering-connectors-release.md` (D-2026-12-20-02: the thirteen connectors that register themselves with the vendor stay released while each is connected once end to end, with what has and has not been seen for each; setting the production token key is what turns them on)
- `2026-12-22-closed-models-from-their-creator.md` (D-2026-12-22-01 to 03, D-2026-12-23-01: open-weight models
  through OpenRouter, closed models from their creator, two routes let past the legal exclusion, and
  no text-only chat model)
- `2026-12-26-one-look-and-code-in-desktop.md` (D-2026-12-26-01 to 03: dark is pure black, every
  signed-in screen has one look, AGI Code fills the Desktop window through a small typed channel while
  its source stays private, and how to go back)
- `2026-12-08-staff-console-roles.md` (staff roles and access for the founder console and employee dashboards; design in `docs/specs/ceo-dashboard/staff-roles.md`)
- `2026-12-12-extension-autonomous-auto.md` (D-2026-12-12-01 to 04: the Chrome extension offers two permission modes, Auto and Ask first; Auto asks only before payments, deleting, the final send, program downloads, app access, signing in and sensitive sites, and the person's own words can answer first; releases accept the store's broad host warning)
- `2026-12-13-extension-page-dialogs.md` (D-2026-12-13-01 to 05: a website's own dialogs are judged by the step that raised them and their text can only tighten; money in a dialog is never answered by words or an earlier approval; a card approval covers that step's same-class confirm once; late questions are cancelled or carded; prompts are never typed; a declined control is never pressed again)
- `2026-12-13-extension-cross-origin-frames.md` (D-2026-12-13-06 to 10: frames follow the page's site rules with a card per origin; a frame card's yes lasts for the task only; the stricter of frame and page decides and a purchase is never softened; an instruction-like frame is withheld; an upload into a frame names the frame as recipient)
- `2026-12-12-model-picker-like-mobile.md` (D-2026-12-12-05 to 08: web, desktop and Chrome use AGI Mobile's picker layout with a title, search and collapsed Filters; models only, Auto alone with Quick as a filter; names only on rows; the Free plan keeps its short list)
- `2026-12-13-chat-and-work-are-one.md` (D-2026-12-13-01 and D-2026-12-24-01: no surface has a separate Chat/Work switch or offers a choice of a task; one composer sends `work_mode` auto, the server decides, and a person asks for a task in words in any shipped language)
- `2026-12-13-vscode-readiness-decisions.md` (E55-E63: approval mode names, command read scope with ask rules, turn-attributed changes and three-group restore, the panel shows the billed account, Stop holds queued follow-ups, AGI Code text and code-block presentation, Open Chat keybindings, budgeted skill index, VS Code turns labelled cli until the server offers coding tools)
- `wire-or-cut.md`

Archived source material:

- The former `docs/archive/2026-05-21-docs-consolidation/` corpus (top-level PRD, mobile PRD, appendices, vision, roadmap, pricing, architecture, hosting, scaling, performance, ownership, handoff, and strategy docs) was removed from the working tree on 2026-06-28; retrieve from git history if needed.
- Archived docs can be mined for detail, but they do not override the `docs/` taxonomy, `PLAN.md`, or this file.

## Locked Decisions

1. AGI Workforce is an OpenAI/Anthropic-style application suite, not just a chat app or CLI. The differentiation is local-first privacy, explicit BYOK, multi-provider routing, and privacy-controlled managed compute across Web, Desktop, Mobile, CLI, VS Code, and Chrome.
   Evidence: `docs/product/suite.md` (the 2026-05-20 application-suite thesis docs were removed from the working tree, git history only; the decision stands per this index).

2. Public brand is AGI. The formal platform name is AGI Workforce. Repo paths, package names, crates, database identifiers, and internal identifiers stay `agiworkforce`.
   Evidence: `ARCHITECTURE.md`, `README.md`, `docs/standards/naming-conventions.md` (the cited `memory/locks/` file never landed in-repo; this index is the lock).

3. The six-surface product boundary is Web, Desktop, Mobile, CLI, VS Code, and Chrome.
   Evidence: `docs/product/suite.md`, `docs/architecture/desktop.md`, `PLAN.md`.

4. Normal synced app chat is shared by Web, Mobile Cloud, and the public Electron Desktop. Chrome remains cloud-only and keeps `chrome.storage.local` authoritative, but every conversation whose turns all carry Managed Cloud provenance automatically mirrors into the same signed-in account conversation store so it is available on Web, Mobile Cloud, and Desktop. Unknown-provenance or any Local/BYOK turn fails closed and permanently disqualifies that Chrome conversation. CLI and VS Code remain local/workspace/task scoped unless the user explicitly hands off selected, redacted context. D-2026-09-15-04 supersedes the earlier two-Desktop-shell language.
   Evidence: `docs/product/suite.md`, `docs/architecture/trust-boundaries.md`, `apps/extension/docs/threat-model.md`.

5. Mobile v1 ships as Local + Cloud; Mobile does not expose BYOK. Managed Free
   is public alpha and enabled after sign-in (founder decision 2026-06-27).
   Paid upgrades remain waitlist/access-code gated (founder clarification
   2026-09-21), while existing paid entitlements continue to resolve across the
   suite. `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident-response
   kill-switch only. Ledgering and abuse controls keep pace with Free usage;
   payment, fraud, refund, chargeback, and provider-term evidence gate opening
   self-serve paid acquisition. Local/BYOK are never silently routed into
   managed cloud.
   Evidence: `docs/product/commercial.md`, `docs/product/suite.md` (the profit-first enterprise-readiness doc was retired in `906fe5cda`; git history only).

6. Local to BYOK is a fork, not a silent transfer or mode flip. The original Local thread remains local forever. The required flow is context selection, secret redaction, payload preview, provider label, and explicit consent.
   Evidence: `docs/product/suite.md`, `PLAN.md`.

7. SDKs are adapters, not architecture. AGI owns runtime schemas, event streams, privacy modes, provider routing, tool contracts, usage accounting, artifact manifests, and generated-file metadata.
   Evidence: `docs/architecture/overview.md` (the SDK-strategy audit doc was removed from the working tree; git history only).

8. Vercel AI Gateway and other managed proxy paths are never default for Local or strict BYOK. They can only be used behind explicit Managed labeling and consent.
   Evidence: `docs/architecture/overview.md`, `docs/product/commercial.md`.

9. Do not hardcode model IDs or provider capabilities. Use the shared model catalogs and provider metadata.
   Evidence: `packages/contracts/types/src/models.json`, `ARCHITECTURE.md` (the cited `memory/locks/` file never landed in-repo; this index is the lock).

10. Auto-routing must be explicit and explainable; silent model substitution is a rejected anti-pattern.
    Evidence: `docs/product/suite.md` (the cited `memory/locks/` auto-routing file never landed in-repo; this index is the lock).

11. One chat layout across six surfaces remains a non-regression rule.
    Evidence: `docs/product/suite.md`, `docs/architecture/desktop.md`.

12. `@agiworkforce/provider-protocol` is the canonical app-level cross-provider contract.
    Evidence: `ARCHITECTURE.md`, `packages/ai/provider-protocol/`, `docs/architecture/overview.md`.

13. Enterprise managed compute requires organization policy, audit logs, support workflow, usage ledger, provider cost snapshots, managed-credit controls, and release-fix traceability before public claims.
    Evidence: `docs/product/commercial.md`, `packages/contracts/types/src/enterprise/`, `apps/web/db/neon/` (the enterprise control-plane doc was retired in `906fe5cda`; git history only).

14. Documentation is current by default and lives in the `docs/` taxonomy described in `AGENTS.md`; historical material lives only in git history. If a live doc conflicts with historical material, the live doc wins.
    Evidence: `docs/README.md`, `docs/development/agent-workflow.md`.

15. The primary CLI command is `agi`. `agiworkforce` remains a compatibility alias, not the preferred user-facing command. User docs and command examples should prefer `agi`; packages, crates, release archives, repo URLs, and existing `~/.agiworkforce` state paths keep `agiworkforce` unless a separate migration plan is approved.
    Evidence: `docs/standards/naming-conventions.md`, `apps/cli/Cargo.toml`, `apps/web/public/install.sh`.

16. Repo naming follows the locked engineering convention: root `PLAN.md` for strategy, `docs/work/` for dated execution queues, root `TODO.md` was retired in commit `906fe5cda`, `CHANGELOG.md` for completed work, durable knowledge in the `docs/` taxonomy described by `docs/README.md`, and evidence ledgers in the live root `audit/` directory. The former `reports/`, `tasks/`, and `docs/archive/` roots were removed on 2026-06-28 (git history only).
    Evidence: `docs/standards/naming-conventions.md`, `docs/development/agent-workflow.md`, `scripts/check-structure-conventions.mjs`.

17. The cloud foundation is Clerk for managed identity and Neon for Postgres. The migration off Supabase is complete: no `@supabase`/Supabase client usage remains in app/package/service code, there is no root `supabase/` directory, and the canonical migrations live in `apps/web/db/neon`. Do not reintroduce Supabase or switch providers by docs-only claims. (Updated 2026-06-27: superseded the prior "production stays on Supabase until verified" wording, which was stale.)
    Evidence: `apps/web/lib/identity/Provider.tsx`, `packages/platform/data-layer/src/adapters/neon.ts`, `apps/web/db/neon/`, `apps/web/.env.example`.

18. `docs/product/definition.md` is the first product read for agents and humans, and `audit/prior-audits/parity-implementation-matrix.md` is the first implementation read for feature/component parity. Older PRDs, generated parity reports, removed corpora retrievable only from git history (`tasks/**`, `reports/**`, `docs/archive/**`), and local screenshot/reference corpora are evidence or working notes unless current docs explicitly promote a conclusion.
    Evidence: `docs/product/definition.md`, `audit/prior-audits/parity-implementation-matrix.md`, `docs/README.md`, `docs/agent-context/doc-status.json`.

19. BYOK provider/model work must use provider-plus-model-plus-capability metadata, not model names alone. `docs/architecture/byok-provider-strategy.md` is the current priority map for direct provider keys, hosted open-model APIs, local runtimes, model families, and developer-surface model-selector grouping. The public Electron Desktop accepts no provider key.
    Evidence: `docs/architecture/byok-provider-strategy.md`, `packages/contracts/types/src/models.json`, `docs/architecture/provider-routing.md`.

20. Surface completion ordering (updated 2026-09-21, founder decision): work
    proceeds one platform at a time in this order: Website, Mobile, Desktop,
    Chrome, CLI, VS Code. The active platform must pass its release gates before
    the next begins, except for shared-contract work required by the active
    platform. Connection verification follows each surface pass. This
    supersedes the 2026-08-05 shortest-remaining-work-first order, the
    2026-08-01 Desktop-first note, the 2026-07-11 Mobile-first sequence, and the
    2026-08-09 cross-surface capability exception. The routing substrate remains
    shared prerequisite work. D-2026-09-15-04 makes Electron the sole public
    Desktop; retained Tauri work is not part of the public Desktop completion
    claim.
    Evidence: `docs/product/definition.md`, `docs/product/requirements.md`.

21. BYOK tool orchestration defaults to Native First when BYOK is active and the selected provider/model supports native tools, but only with visible provider/model/tool labels, retention/cost disclosure, and consent for risky payloads. Native First never applies to Local mode.
    Evidence: `docs/product/requirements.md`, `docs/architecture/byok-provider-strategy.md`.

22. Managed-Cloud pricing/metering reconciliation (founder decision,
    2026-07-11, with the acquisition clarification of 2026-09-21): the billing
    catalog and checkout infrastructure define supported plans, currencies,
    proration, top-ups, and accounting, but they do not by themselves open
    purchasing. Free access is available after sign-in; new paid subscriptions
    and upgrades remain waitlist/access-code gated until the founder opens
    self-serve acquisition. Existing paid entitlements remain valid across all
    six surfaces. Current prices and model costs come from executable catalogs,
    not this decision prose. Metering is value-based; user-facing usage follows
    the shared percentage/reset-time contract except where an actual purchase
    must show its denomination. Web search and code execution remain separately
    capability-, deployment-, policy-, and trust-gated.
    Evidence: `docs/product/definition.md` (billing plan table), `packages/contracts/types/src/billing-catalog.ts`, `apps/web/lib/pricing.ts` (the originally cited tier-metering plan, unit-economics doc, and products README were retired in `906fe5cda`; git history only. Team $25/$240 confirmed by founder 2026-08-05; individual plans billed monthly only from 2026-09-27, D-2026-09-27-01 in `docs/decisions/2026-09-27-founder-decisions.md`). Sonnet 5 retirement: `packages/ai/model-registry/catalog/models.curation.json` (the Anthropic default-model entry's costOverride field), `packages/ai/model-registry/tests/catalog-policy.test.mjs`.

23. Routing thesis (founder, 2026-08-05): Different model, provider, reasoning-effort, tool-harness, and deployment configurations occupy different points on the quality–cost–latency frontier. AGI Workforce selects and governs the cheapest configuration that meets a measurable task-specific quality threshold. Implementation contract: routing selects an ExecutionPlan (model snapshot, provider endpoint, reasoning effort, service tier, execution location, harness version, cache policy, verifier, fallback policy, budget, approval policy), never a bare model name; quality thresholds are task-family-specific and measured (CPST plus the eval corpus, per the design doc); hard constraints, trust mode, capability, tier entitlement, latency lane, tenant policy, filter candidates before any cost ranking; auto-routing stays explicit and explainable per Decision #10.
    Evidence: `docs/architecture/execution-plan-contract.md`, `crates/agiworkforce-model-registry/src/lib.rs`, `audit/prior-audits/parity-implementation-matrix.md` (2026-08-05 founder decisions section).

24. Ecosystem continuity (founder clarification 2026-09-21): one account and
    one effective entitlement span all six surfaces. Web, Mobile Cloud, Desktop
    Cloud, and eligible Chrome Managed Cloud share the Account Cloud objects.
    Desktop Code, CLI, and VS Code share host-owned local sessions, tools,
    permissions, files, and credential references. Desktop bridges the two only
    through an explicit, provenance-preserving, secret-scanned handoff. The
    product takes capability/workflow references from ChatGPT and Claude but
    does not copy their branding, layouts, assets, or private implementation.
    Evidence: `docs/product/definition.md`,
    `docs/product/experience-contract.md`,
    `docs/research/chatgpt-claude-ecosystem-delta-2026-09-21.md`.

25. Web v1 keeps a strict per-request nonce CSP and accepts dynamic rendering
    as its security cost. Do not replace the nonce with `unsafe-inline`, weaken
    the policy to regain static generation, or change the production bundler
    solely for this optimization. The current Next.js 16.3.5 CSP guide says
    nonce CSP requires dynamic rendering and identifies experimental App
    Router SRI as the static alternative. The guide no longer carries the
    older webpack-only restriction, and the installed Next config accepts the
    SRI option, but SRI remains experimental and does not handle dynamically
    generated scripts. Revisit when the path is stable and a production
    measurement shows that server rendering is material; any migration must
    preserve strict script/style enforcement and pass production CSP,
    hydration, identity, analytics-consent and public-route cache tests.
    Evidence: `apps/web/proxy.ts`, `apps/web/app/layout.tsx`, installed
    `next@16.3.5` documentation and schema, and the [official Next.js CSP
    guide](https://nextjs.org/docs/app/guides/content-security-policy), reviewed
    2026-09-22.

26. Web support is the help centre, the support assistant, signed-in tickets
    and direct email to `contact@agiworkforce.com`. The founder decided on
    2026-09-27, in the manner of Intercom Fin as Anthropic runs it, that the
    assistant mounts on the website and inside the product and is on by
    default, with two kill switches: `NEXT_PUBLIC_SUPPORT_WIDGET_ENABLED=0`
    hides the widget and `SUPPORT_AGENT_ENABLED=0` stops automated answers,
    after which the widget offers to send the question to a person. This
    supersedes the earlier Web v1 decision to keep the widget unmounted. Its
    client graph loads after hydration through `next/dynamic`, so the public
    root bundle does not carry it. The signed-in account menu still exposes the
    direct mail channel in two clicks; Free through Max promise no response
    time. Code can verify the route and address but not that a person watches
    the inbox, so confirmed monitoring remains a founder-operated launch gate.
    Evidence: `apps/web/features/support/components/SupportWidgetEntry.tsx`,
    `apps/web/features/support/lib/widget-flag.ts`,
    `apps/web/lib/support/agent/answer/model-route.ts`,
    `apps/web/shared/components/layout/AccountMenuItems.tsx`,
    `apps/web/e2e/support-entry.spec.ts`, `docs/runbooks/support-operations.md`
    and `audit/decisions/founder-actions.md`.

27. Web v1 retains the provider-first-chunk peek on direct adapter responses.
    It preserves provider HTTP status and lets managed failover rotate before
    response headers are committed. The standard managed-chat workflow already
    opens its durable response independently of visible model text, and three
    zero-cost configured free-router localhost samples on 2026-09-22 measured
    fetch-to-first-chunk at 6,135 ms with cold development compilation, then
    1,124 ms and 813 ms warm. The two warm samples reached the first-paint proxy
    at 2,635 ms and 2,016 ms. That evidence does not justify replacing real
    HTTP/provider errors with in-band SSE errors. Revisit only with deployed
    intermediary timeout evidence or a production-like SLO breach; retain the
    direct-path failure and failover semantics in any alternative.
    Evidence: `apps/web/e2e/chat-live-latency.spec.ts`,
    `apps/web/lib/client/chat-latency.ts`,
    `apps/web/app/api/llm/v1/chat/completions/route.ts` and WEB-053 in
    `audit/prior-audits/web-public-release-audit.md`.

28. Plain managed chat gives the durable workflow 500 ms to produce its first
    event. If that opening budget expires, the route cancels the durable start
    before beginning the inline fallback and opens the shared cooldown. It must
    not race durable and inline provider execution: doing so can duplicate tool
    effects, usage settlement and provider spend. AGI Work keeps its durable
    execution contract and is not converted into an inline turn by this chat
    latency budget. The browser stream contract disables intermediary buffering
    and emits a heartbeat every 2 seconds; arrived content is held for at most
    one animation frame, never paced for presentation. Authenticated localhost
    evidence on 2026-09-22 measured the durable first event at 26 ms, route
    response at 331 ms, browser fetch-to-first-chunk at 375 ms and completion at
    2,137 ms on a zero-cost configured free-router turn.
    Evidence: `apps/web/lib/workflows/durable-stream-liveness.ts`,
    `apps/web/app/api/llm/v1/chat/completions/lib/sse-heartbeat.ts`,
    `apps/web/lib/client/frame-coalesced-appender.ts`,
    `apps/web/e2e/chat-live-latency.spec.ts` and WEB-100 to WEB-102 in
    `audit/prior-audits/web-public-release-audit.md`.

## Outdated Or Historical

- Former top-level PRD, mobile PRD, appendices, vision, roadmap, pricing, architecture, hosting, scaling, performance, ownership, handoff, and strategy docs were removed with `docs/archive/` on 2026-06-28 and are retrievable only from git history.
- The `memory/locks/` pricing and BYOK lock files cited by older docs never landed in-repo; their surviving conclusions are captured by this index (Decisions #19 and #22) and do not make AGI-managed cloud or credits part of mobile v1.
- On silent routing, the governing statement is Decision #10 in this index (the older `memory/locks/` auto-routing files never landed in-repo).
- Git-history-only material (`docs/archive/**`, `tasks/**`) and generated audit reports are evidence only unless a current doc explicitly promotes a conclusion.

## Conflict Rule

If a current doc conflicts with code, verify code behavior first, then update the doc and decision index in the same change. If archived material conflicts with current docs, do not patch the archive; update current docs only when the current decision itself changes.
