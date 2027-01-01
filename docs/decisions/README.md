# Current Decisions

Status: Current
Owner: Founder + platform lead
Last reviewed: 2026-12-26 (the record table, its states, and the locked decisions named in a "Later" line)
Last updated: 2026-12-31
Last updated: 2027-01-01

This is the index of every decision record and the list of locked product and architecture decisions
that settle a conflict between documents. It is intentionally shorter than the archived PRD corpus.

## Decision Sources

Which source answers which question is settled by `AGENTS.md` section 2, not by a list here;
agents find the owner for a question through `docs/agent-context/README.md`.

Every decision record in this folder is listed here, oldest first. Each is a record of what was
decided on its date; a later record can replace it, and code that contradicts a current record is
wrong. "Current" is about the decision, not about the code: whether something is built, deployed or
switched on is in `docs/architecture/release-architecture.md`.

| Record                                                                                                  | Decides                                                                                                                                                                                                                                                    | State on 2026-12-26                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [0001-guardian-architecture](0001-guardian-architecture.md)                                             | The design of AGI Guardian, the automated repository reviewer                                                                                                                                                                                              | Current                                                                                                                                                                                                                                                                          |
| [2026-07-30-enterprise-local-verifier-retention](2026-07-30-enterprise-local-verifier-retention.md)     | Enterprise verifier code stays without claims that it runs                                                                                                                                                                                                 | Current                                                                                                                                                                                                                                                                          |
| [2026-09-04-region-neutral-data-residency](2026-09-04-region-neutral-data-residency.md)                 | Processing in the United States on an architecture that could serve other regions                                                                                                                                                                          | Superseded in part, twice: managed inference for ordinary users by D-2026-11-30-02, and one named route by D-2026-12-22-02. The database moves with D-2026-12-25-02                                                                                                              |
| [2026-09-05-living-decision-model](2026-09-05-living-decision-model.md)                                 | The question-to-tradeoff shape for decisions, with D-2026-09-05-01 to -15 and D-2026-09-06-16 and -17 on models, routing, billing and Desktop                                                                                                              | Current; the proposal to retire the Electron shell superseded by D-2026-09-15-04                                                                                                                                                                                                 |
| [2026-09-10-managed-gateway-routes](2026-09-10-managed-gateway-routes.md)                               | Questions put to the founder on tool approval, managed routes and project chats                                                                                                                                                                            | Decided by `2026-09-15-founder-decisions.md`; D-2026-09-10-03 (project chats as tasks) superseded by D-2026-12-24-01                                                                                                                                                             |
| [2026-09-15-founder-decisions](2026-09-15-founder-decisions.md)                                         | D-2026-09-15-01 to -26: approvals, memory, Desktop, sign-in, gateways, plans, India, releases                                                                                                                                                              | Superseded in part: the default clause of -01 by E29; -04 changed on 2026-10-24 (its own note); -05 for AGI Code on Desktop by D-2026-12-24-03; -16 for paid plans on 2026-09-27; -18 as a pricing rule by `2026-11-28-global-usd-catalog.md`                                    |
| [2026-09-27-founder-decisions](2026-09-27-founder-decisions.md)                                         | D-2026-09-27-01 and -02, the D-2026-09-28 set and D-2026-10-25-01 and -02: billing, voice, connectors, scope of each app                                                                                                                                   | Current; D-2026-09-28-24 superseded by D-2026-12-07-03                                                                                                                                                                                                                           |
| [2026-11-10-founder-decisions](2026-11-10-founder-decisions.md)                                         | D-2026-11-10-01 to -03: the empty mobile chat, the Local and Cloud switch, the mobile logo                                                                                                                                                                 | Current; -01 amended by D-2026-11-12-02; -03 amended for the welcome page by D-2026-12-29-06                                                                                                                                                                                     |
| [2026-11-12-founder-decisions](2026-11-12-founder-decisions.md)                                         | D-2026-11-12-01 to -09: the mobile side panel, Settings, composer and model picker                                                                                                                                                                         | Current; -01 amended by D-2026-11-13-05 and D-2026-12-04-02                                                                                                                                                                                                                      |
| [2026-11-13-founder-decisions](2026-11-13-founder-decisions.md)                                         | D-2026-11-13-01 to -08: features most of the four apps share, accounts on a phone, consent to improve models                                                                                                                                               | Current; -05 amended by D-2026-12-04-02                                                                                                                                                                                                                                          |
| [2026-11-27-founder-decisions](2026-11-27-founder-decisions.md)                                         | D-2026-11-27-01 with its amendments: how a chat prompt version is gated before customers get it                                                                                                                                                            | Current                                                                                                                                                                                                                                                                          |
| [2026-11-28-founder-decisions](2026-11-28-founder-decisions.md)                                         | D-2026-11-28-00 to -36: engineering questions are engineering's, local inference, privacy, execution plans, evidence, hygiene                                                                                                                              | Current; -28 superseded for connectors by D-2026-12-07-04                                                                                                                                                                                                                        |
| [2026-11-28-basic-price-8-usd](2026-11-28-basic-price-8-usd.md)                                         | The price of the Basic plan                                                                                                                                                                                                                                | Superseded as a whole by D-2026-12-24-05: the plan no longer exists                                                                                                                                                                                                              |
| [2026-11-28-global-usd-catalog](2026-11-28-global-usd-catalog.md)                                       | One global price list in US dollars                                                                                                                                                                                                                        | Current; it still names Basic, which D-2026-12-24-05 removed                                                                                                                                                                                                                     |
| [2026-11-28-recorded-founder-instructions](2026-11-28-recorded-founder-instructions.md)                 | Standing instructions on releases, accounts and product (R-01 onward)                                                                                                                                                                                      | Current; the backup-branch step of R-03 superseded by D-2026-12-03-02                                                                                                                                                                                                            |
| [2026-11-30-recorded-founder-instructions](2026-11-30-recorded-founder-instructions.md)                 | D-2026-11-30-01 to -31: any model, provider and gateway, caching, media, agents, spending approval                                                                                                                                                         | Current; the plan list in -08 changed by D-2026-12-24-05; -12 narrowed by D-2026-12-09-01                                                                                                                                                                                        |
| [2026-12-01-free-and-plan-limits](2026-12-01-free-and-plan-limits.md)                                   | D-2026-12-01-01 to -12: Free for every account and how limits grow and are shown                                                                                                                                                                           | Superseded in part: everything about Basic by D-2026-12-24-05                                                                                                                                                                                                                    |
| [2026-12-02-founder-decisions](2026-12-02-founder-decisions.md)                                         | D-2026-12-02-01 to -25: references, ownership, plans, models, brand, repository, hosting, legal text                                                                                                                                                       | Superseded in part: -12 for Auto by D-2026-12-29-02; -15 (name) by D-2026-12-24-01; -17 (branch) by D-2026-12-03-02; -18 (public repository) by D-2026-12-24-08; -19 (Vercel) by D-2026-12-25-02; -25 for web, desktop and Chrome by D-2026-12-12-05 to -08. Notes in the record |
| [2026-12-02-engineering-decisions](2026-12-02-engineering-decisions.md)                                 | E29 to E32: Auto asks before anything that reaches past the account, workspace policy, Remote Control, admin roles                                                                                                                                         | Current                                                                                                                                                                                                                                                                          |
| [2026-12-03-founder-decisions](2026-12-03-founder-decisions.md)                                         | D-2026-12-03-01 and -02: what Upgrade shows, and no backup branch before a production migration                                                                                                                                                            | Current                                                                                                                                                                                                                                                                          |
| [2026-12-04-founder-decisions](2026-12-04-founder-decisions.md)                                         | D-2026-12-04-01 and -02: the cookie banner floats over the page; the phone's Settings is a short list                                                                                                                                                      | Current                                                                                                                                                                                                                                                                          |
| [2026-12-04-engineering-decisions](2026-12-04-engineering-decisions.md)                                 | E33 to E54: the CLI version floor, Free projects and Chrome, consent-first analytics, scheduled checks, context cap per plan, indexes rendered and not committed (E39), AGI Code panel, upgrade and limit wording, CLI approval prompt, workspace lockdown | Current; E38 amended by D-2026-12-07-01; E48 superseded by D-2026-12-07-04                                                                                                                                                                                                       |
| [2026-12-07-founder-decisions](2026-12-07-founder-decisions.md)                                         | D-2026-12-07-01: how long a Free chat may grow                                                                                                                                                                                                             | Current                                                                                                                                                                                                                                                                          |
| [2026-12-07-email-card-connect](2026-12-07-email-card-connect.md)                                       | D-2026-12-07-02: the email draft card says Connect                                                                                                                                                                                                         | Current                                                                                                                                                                                                                                                                          |
| [2026-12-07-inline-connector-connect](2026-12-07-inline-connector-connect.md)                           | D-2026-12-07-03: a chat offers Connect for any connector it needs and carries on                                                                                                                                                                           | Current                                                                                                                                                                                                                                                                          |
| [2026-12-07-skills-and-connectors-on-every-plan](2026-12-07-skills-and-connectors-on-every-plan.md)     | D-2026-12-07-04 and -05: skills, connectors and office files on every plan, and what Free does not get                                                                                                                                                     | Current                                                                                                                                                                                                                                                                          |
| [2026-12-08-ads-pilot-built-switched-off](2026-12-08-ads-pilot-built-switched-off.md)                   | D-2026-12-08-01 to -04 (ads): the mechanism is built, we serve every ad ourselves, every switch off                                                                                                                                                        | Current; merged by pull request 681. Whether to show ads is undecided                                                                                                                                                                                                            |
| [2026-12-08-staff-console-roles](2026-12-08-staff-console-roles.md)                                     | D-2026-12-08-01 to -15 (staff) and D-2026-12-10-01 to -08: staff roles, what each may do, governed settings, one control plane for plans, grants and analytics                                                                                             | Current; design in `docs/specs/ceo-dashboard/staff-roles.md`                                                                                                                                                                                                                     |
| [2026-12-09-one-plugins-entry-and-wider-settings](2026-12-09-one-plugins-entry-and-wider-settings.md)   | D-2026-12-09-05 to -09 and -14: one Plugins entry in Settings, one directory, old addresses kept                                                                                                                                                           | Current; merged by pull request 720                                                                                                                                                                                                                                              |
| [2026-12-09-two-month-shutdown-window](2026-12-09-two-month-shutdown-window.md)                         | D-2026-12-09-01: a model with a published shutdown within two calendar months leaves now                                                                                                                                                                   | Current; narrows D-2026-11-30-12                                                                                                                                                                                                                                                 |
| [2026-12-09-workspace-memory-per-member](2026-12-09-workspace-memory-per-member.md)                     | D-2026-12-09-02 to -04: a workspace without a policy restricts nothing; memory starts off for each member                                                                                                                                                  | Current                                                                                                                                                                                                                                                                          |
| [2026-12-09-extension-all-sites-at-install](2026-12-09-extension-all-sites-at-install.md)               | D-2026-12-09-10 to -13: the Chrome extension holds all sites from install, and what it never does                                                                                                                                                          | Superseded in part: what Auto asks before (-12) by D-2026-12-12-02                                                                                                                                                                                                               |
| [2026-12-12-extension-autonomous-auto](2026-12-12-extension-autonomous-auto.md)                         | D-2026-12-12-01 to -04: the Chrome extension has two permission modes, Auto and Ask first                                                                                                                                                                  | Current                                                                                                                                                                                                                                                                          |
| [2026-12-12-model-picker-like-mobile](2026-12-12-model-picker-like-mobile.md)                           | D-2026-12-12-05 to -08: web, desktop and Chrome use the mobile picker layout                                                                                                                                                                               | Current                                                                                                                                                                                                                                                                          |
| [2026-12-13-chat-and-work-are-one](2026-12-13-chat-and-work-are-one.md)                                 | D-2026-12-13-01 (chat) and D-2026-12-24-01: one composer, and no surface offers a choice of a task                                                                                                                                                         | Current; the "Run as task" row superseded by D-2026-12-24-01                                                                                                                                                                                                                     |
| [2026-12-13-extension-page-dialogs](2026-12-13-extension-page-dialogs.md)                               | D-2026-12-13-01 to -05 (dialogs): how the extension answers a website's own dialogs                                                                                                                                                                        | Current                                                                                                                                                                                                                                                                          |
| [2026-12-13-extension-cross-origin-frames](2026-12-13-extension-cross-origin-frames.md)                 | D-2026-12-13-06 to -10 (frames): how the extension works inside frames from other sites                                                                                                                                                                    | Current                                                                                                                                                                                                                                                                          |
| [2026-12-13-support-conversation-spine](2026-12-13-support-conversation-spine.md)                       | D-2026-12-13-01 to -13 (support): one conversation, the ticket as its case, who answers, refunds, retention                                                                                                                                                | Current; merged by pull request 698                                                                                                                                                                                                                                              |
| [2026-12-13-vscode-readiness-decisions](2026-12-13-vscode-readiness-decisions.md)                       | E55 to E63: approval names, command scope, restore groups, billed account, a chat apart from its account or project, Stop, keybindings                                                                                                                     | Current                                                                                                                                                                                                                                                                          |
| [2026-12-20-google-connectors-before-verification](2026-12-20-google-connectors-before-verification.md) | D-2026-12-20-01: Google connectors are offered before Google verifies the app, behind an account limit                                                                                                                                                     | Current                                                                                                                                                                                                                                                                          |
| [2026-12-20-self-registering-connectors-release](2026-12-20-self-registering-connectors-release.md)     | D-2026-12-20-02: a self-registering connector stays released while it is proven and comes off if it fails                                                                                                                                                  | Current; applied the same day: four came off, three are still unproven                                                                                                                                                                                                           |
| [2026-12-22-closed-models-from-their-creator](2026-12-22-closed-models-from-their-creator.md)           | D-2026-12-22-01 to -03 and D-2026-12-23-01 and -02: open weights through OpenRouter, closed models from their creator, newest models tested after the deploy                                                                                               | Superseded in part: -23-02 for Kimi in Auto by D-2026-12-29-02                                                                                                                                                                                                                   |
| [2026-12-24-agi-code-redesign-and-own-plans](2026-12-24-agi-code-redesign-and-own-plans.md)             | D-2026-12-24-02 to -04, -07 and -09: AGI Code from T3 Code, a plan the person already pays for, closed source, the label "Your key"                                                                                                                        | Current; "Your plan" is planned, not built                                                                                                                                                                                                                                       |
| [2026-12-24-basic-plan-removed](2026-12-24-basic-plan-removed.md)                                       | D-2026-12-24-05 and -06: plans are Free, Premium, Max and Ultra; credits without a plan                                                                                                                                                                    | Current; on main, not deployed; credits without a plan switched off and awaiting migration 0488                                                                                                                                                                                  |
| [2026-12-24-private-repository-own-machines](2026-12-24-private-repository-own-machines.md)             | D-2026-12-24-08: the repository goes private once its checks run on our machines                                                                                                                                                                           | Decided, not done; its GitHub Team recommendation replaced by D-2026-12-25-01                                                                                                                                                                                                    |
| [2026-12-25-zero-infrastructure-cost](2026-12-25-zero-infrastructure-cost.md)                           | D-2026-12-25-01 and -02: no monthly infrastructure bill; the full stack on the Mac Studio by 2027-01-01                                                                                                                                                    | Decided and prepared, not done: production still runs on Vercel and Neon                                                                                                                                                                                                         |
| [2026-12-26-council](2026-12-26-council.md)                                                             | D-2026-12-26-11 to -23: Council, several models on one request, as its own very high cost choice on paid plans                                                                                                                                             | Built in every app; closed in production until migration 0507 is applied                                                                                                                                                                                                         |
| [2026-12-27-frame-of-the-chat](2026-12-27-frame-of-the-chat.md)                                         | D-2026-12-27-01 to -05: the first row never moves, a folded list leaves nothing, one side panel with tabs, one message box in Home and Code, a question takes its place                                                                                    |
| [2026-12-27-native-phone-apps](2026-12-27-native-phone-apps.md)                                         | D-2026-12-27-06 and -07: the phone apps will be native in Swift and Kotlin; the Expo app is not rebuilt and follows the website in its values only; -07 amended for the first run by D-2026-12-29-04                                                       |
| [2026-12-26-one-look-and-code-in-desktop](2026-12-26-one-look-and-code-in-desktop.md)                   | D-2026-12-26-01 to -03: dark is pure black, every signed-in screen has one look, AGI Code fills the Desktop window through a small typed channel while its source stays private                                                                            |
| [2026-12-26-quick-write](2026-12-26-quick-write.md)                                                     | D-2026-12-26-04 to -10 and -24 to -26: dictating and writing into any app from the desktop, speech on the computer, a list kept only there                                                                                                                 | Current                                                                                                                                                                                                                                                                          |
| [2026-12-29-move-before-launch](2026-12-29-move-before-launch.md)                                       | D-2026-12-29-01: the product moves to the Mac Studio before the public launch, which follows two calm weeks later                                                                                                                                          | Current                                                                                                                                                                                                                                                                          |
| [2026-12-29-mobile-first-run](2026-12-29-mobile-first-run.md)                                           | D-2026-12-29-04 to -06: the phone app's first run is the age and one welcome page, its introductions are one sheet, and both take the website's look                                                                                                       | Current                                                                                                                                                                                                                                                                          |
| [2026-12-29-what-auto-may-choose](2026-12-29-what-auto-may-choose.md)                                   | D-2026-12-29-02 and -03: on managed cloud Auto never chooses a provider each person turns on by name, and every plan's Auto ends on the fast Anthropic model                                                                                               | Current                                                                                                                                                                                                                                                                          |
| [2026-12-30-releases-through-cloudflare](2026-12-30-releases-through-cloudflare.md)                     | D-2026-12-30-01: GitHub builds and checks, the owner's Mac signs, Cloudflare delivers AGI Desktop and the CLI                                                                                                                                              | Current                                                                                                                                                                                                                                                                          |
| [2026-12-30-desktop-frameworks](2026-12-30-desktop-frameworks.md)                                       | D-2026-12-30-02 to -05: Electron stays AGI Desktop, Tauri becomes the small second app with Local and own-key chats, GPUI waits, Rattle is not used                                                                                                        | Current                                                                                                                                                                                                                                                                          |
| [2026-12-30-questions-need-no-permission](2026-12-30-questions-need-no-permission.md)                   | D-2026-12-30-06: AGI's question to the person is shown at once under every approval setting                                                                                                                                                                |
| [2026-12-31-services-chosen-in-the-console](2026-12-31-services-chosen-in-the-console.md)               | D-2026-12-31-01 to -04: the CEO chooses who does each paid job in the console, a search counts the same whoever does it, searches use Fast Search, DeepSeek stays out of Auto                                                                              | Current                                                                                                                                                                                                                                                                          |
| [2027-01-01-vercel-first-private-repository](2027-01-01-vercel-first-private-repository.md)             | D-2027-01-01-01 and -02: `main` goes live on Vercel and Neon before any move, and the repository goes private with its checks on laptops and in cloud sessions                                                                                             |
| [wire-or-cut](wire-or-cut.md)                                                                           | A running list of code without an entry point: wired or deleted, with the evidence                                                                                                                                                                         | Current; entries carry their own dates                                                                                                                                                                                                                                           |

### Identifiers that name more than one decision

On two days, two or three records were numbered at the same time, so these identifiers are not
unique: **D-2026-12-08-01 to -04** (ads pilot, staff console) and **D-2026-12-13-01 to -10** (chat and
work, page dialogs, cross-origin frames, support). Many files cite them, so they stay as they are.
Cite one of them together with its file name. A new record takes the next free number for its date:
search this folder for the date first.

## Writing, changing and superseding a decision

Who may decide is in `docs/company/decisions-and-approvals.md`. How a record is written, indexed,
superseded and retired is in `docs/standards/documentation.md`, "Decision records". In short: one
file for each decision or one session of decisions, a stable `D-YYYY-MM-DD-NN` identifier (`E<n>` when
engineering settled it), a row in the table above in the same change, and a dated note in the old
record when a new one replaces it. A decision's own words are never edited.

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
   Evidence: `docs/product/commercial.md`, `docs/product/suite.md` (the profit-first enterprise-readiness doc was removed from the working tree; git history only).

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
    Evidence: `docs/product/commercial.md`, `packages/contracts/types/src/enterprise/`, `apps/web/db/neon/` (the enterprise control-plane doc was removed from the working tree; git history only).

14. Documentation is current by default and lives in the `docs/` taxonomy described in `docs/standards/documentation.md`; historical material lives only in git history. If a live doc conflicts with historical material, the live doc wins.
    Evidence: `docs/README.md`, `docs/development/agent-workflow.md`.

15. The primary CLI command is `agi`. `agiworkforce` remains a compatibility alias, not the preferred user-facing command. User docs and command examples should prefer `agi`; packages, crates, release archives, repo URLs, and existing `~/.agiworkforce` state paths keep `agiworkforce` unless a separate migration plan is approved.
    Evidence: `docs/standards/naming-conventions.md`, `apps/cli/Cargo.toml`, `apps/web/public/install.sh`.

16. Repo naming follows the locked engineering convention: root `PLAN.md` for strategy, `docs/work/` for dated execution queues, root `TODO.md` was retired, `CHANGELOG.md` for completed work, durable knowledge in the `docs/` taxonomy described by `docs/README.md`, and evidence ledgers in the live root `audit/` directory. The former `reports/`, `tasks/`, and `docs/archive/` roots were removed on 2026-06-28 (git history only).
    Evidence: `docs/standards/naming-conventions.md`, `docs/development/agent-workflow.md`, `scripts/check-structure-conventions.mjs`.

17. The cloud foundation is Clerk for managed identity and Neon for Postgres. The migration off Supabase is complete: no `@supabase`/Supabase client usage remains in app/package/service code, there is no root `supabase/` directory, and the canonical migrations live in `apps/web/db/neon`. Do not reintroduce Supabase or switch providers by docs-only claims. (Updated 2026-06-27: superseded the prior "production stays on Supabase until verified" wording, which was stale.)
    Later (2026-12-26): D-2026-12-25-02 moves the database from Neon to Postgres on the Mac Studio. That is decided and prepared (`infrastructure/self-host/`, `docs/MAC_STUDIO_SETUP.md`), not done: Neon is the production database today and stays configured as the way back. Clerk and the migration chain in `apps/web/db/neon` do not change.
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
    claim. D-2026-12-30-03 adds the Tauri app as a second public Desktop once it
    has passed its release stage; until then this stands.
    Contested: later records plan one launch across all six surfaces. The conflict is CX-009 in
    `audit/registers/contradictions.md` and waits for the founder.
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
    Later (2026-12-26): individual plans are Free, Premium, Max and Ultra (D-2026-12-24-05), and a
    person on Free may buy credits without a plan once that switch is opened (D-2026-12-24-06).
    Evidence: `docs/product/definition.md` (billing plan table), `packages/contracts/types/src/billing-catalog.ts`, `apps/web/lib/pricing.ts` (the originally cited tier-metering plan, unit-economics doc, and products README were removed from the working tree; git history only. Team $25/$240 confirmed by founder 2026-08-05; individual plans billed monthly only from 2026-09-27, D-2026-09-27-01 in `docs/decisions/2026-09-27-founder-decisions.md`). Sonnet 5 retirement: `packages/ai/model-registry/catalog/models.curation.json` (the Anthropic default-model entry's costOverride field), `packages/ai/model-registry/tests/catalog-policy.test.mjs`.

23. Routing thesis (founder, 2026-08-05): Different model, provider, reasoning-effort, tool-harness, and deployment configurations occupy different points on the quality, cost and latency frontier. AGI Workforce selects and governs the cheapest configuration that meets a measurable task-specific quality threshold. Implementation contract: routing selects an ExecutionPlan (model snapshot, provider endpoint, reasoning effort, service tier, execution location, harness version, cache policy, verifier, fallback policy, budget, approval policy), never a bare model name; quality thresholds are task-family-specific and measured (CPST plus the eval corpus, per the design doc); hard constraints, trust mode, capability, tier entitlement, latency lane, tenant policy, filter candidates before any cost ranking; auto-routing stays explicit and explainable per Decision #10.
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
    Later (2026-12-26): D-2026-12-13-01 to -04 of `2026-12-13-support-conversation-spine.md` made one
    support conversation the thread and the ticket its case. -05 made the response target a governed
    setting, and `/sla` publishes a target first response for these plans, so "promise no response
    time" no longer describes the product. `docs/runbooks/support-operations.md` owns the targets.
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
