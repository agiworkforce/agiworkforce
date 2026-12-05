# AGI Product Requirements Document

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-05

This is the long-form product requirements document for AGI and AGI Workforce.
It is the durable product spec for humans and coding agents when the compact
source-of-truth docs are not enough. Use it with:

- `docs/product/definition.md` for the compact product lock.
- `docs/product/commercial.md` for plans, the Free plan and what Free gets on each surface.
- `audit/prior-audits/parity-implementation-matrix.md` for feature-by-feature parity status.
- `docs/architecture/byok-provider-strategy.md` for provider and model routing.
- `docs/decisions/README.md` for conflict resolution.
- `knowledge-base/70-qa/start-here/free-launch-readiness.md` for how far each Free launch line
  has got on each surface. This document states what must be true, not what has been seen.

### How a requirement is written

A functional requirement in this document has four parts, and a statement missing one is
not yet testable:

| Part       | Rule                                                                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ID         | Surface or area prefix plus a number (`M-CHAT-004`, `W-ACC-002`). IDs are never reused.                                                                    |
| Statement  | One behaviour on one surface or one shared owner, in the present tense.                                                                                    |
| Acceptance | What a tester does and what they see or what the server returns, so the result is pass or fail without judgement.                                          |
| Owner      | The decision ID, the document section or the code symbol that makes it a requirement. Code owners are cited by path and symbol, because line numbers move. |

"Unknown" in an acceptance or owner cell means no decision, document or code owner was found
on 2026-12-05; such a line is a placeholder for the owner to settle, not a requirement to
build against. Evidence of what has been seen working lives in
`audit/ledger/verification-records.jsonl`, never here (`AGENTS.md` section 13). Sections 11
to 15 and 16.5 follow this format; section 23.4 is a gate list (area, acceptance,
source) without IDs. The Mobile tables in section 10 have IDs and
acceptance but no owner column; their owner is section 10 itself and `definition.md`,
Surface Roles. The other lists in sections 6, 8, 9 and 16 to 22 state scope, not testable
requirements, and are converted as each area is next changed.

This document intentionally uses AGI-owned product language. OpenAI and
Anthropic are competitive references, not sources of proprietary implementation,
visual assets, or copy.

## 1. Executive Summary

AGI is an OpenAI/Anthropic-style application suite for users who want the same
level of product capability as ChatGPT, Claude, Codex, and Claude Code, without
being locked into one model lab.

The suite has six first-class surfaces:

1. Website
2. Mobile
3. Desktop
4. Chrome Extension
5. CLI
6. VS Code Extension

The recorded development order is Website, Mobile, Desktop, Chrome, CLI, and
VS Code (founder direction, 2026-09-21; Decision 20 in `docs/decisions/README.md`).
It governs where development effort goes; it does not say which surfaces are
public. The Free launch scope covers all six surfaces (`commercial.md`, "Free On
Each Surface"; section 23.4 here), and on 2026-12-04 the Web app, the Chrome
extension, the CLI and the VS Code extension were already publicly obtainable
while Desktop and Mobile were not (`free-launch-readiness.md`, Build and release
row). The conflict between the serial order and six-surface parity is CX-009 in
`audit/registers/contradictions.md`; until the founder settles it there, both
stand as written.

AGI's core differentiation is:

- Local-first privacy.
- BYOK, meaning Bring Your Own Key.
- Multi-provider routing.
- Hosted open-model and local model support.
- AGI Managed Cloud Free for every signed-in account, with no invitation and no
  end date (D-2026-12-01-01), and paid upgrades waitlist/access-code gated.
- One unified chat that can handle normal chat, files, reference material,
  images, artifacts, tools, connectors, and developer workflows without splitting
  users into separate chat products.

AGI v1 must feel like a serious modern AI application suite, not a demo, not a
model playground, and not a collection of disconnected tools. Each surface should
have its own native shape, but all surfaces should share the same trust model,
model/provider rules, session model, artifact model, memory model, and source of
truth.

## 2. Locked Product Decisions

### 2.1 Brand

- Public product name: AGI.
- Formal platform and repo name: AGI Workforce.
- User-facing CLI command: `agi`.
- Internal repo, package, crate, and database identifiers may continue to use
  `agiworkforce` unless a separate migration is approved.

### 2.2 Development Order

The surface roster and current serial order are fixed by the founder's
2026-09-21 direction. This supersedes the shortest-remaining-work-first order
recorded on 2026-08-05:

| Order | Surface           | Meaning                                                                            |
| ----- | ----------------- | ---------------------------------------------------------------------------------- |
| 1     | Website           | Public site, signed-in Cloud product, account, and launch support.                 |
| 2     | Mobile            | Native Local/Cloud app; must pass App Store release requirements.                  |
| 3     | Desktop           | Managed-cloud Electron shell, approved local files/tools, artifacts, computer use. |
| 4     | Chrome Extension  | Browser context, capture, native bridge, page automation.                          |
| 5     | CLI               | Developer engine and terminal agent.                                               |
| 6     | VS Code Extension | IDE-native developer workflow.                                                     |

The parity ledger may track all six surfaces at all times. Implementation does
not run on all six at once. A future agent must not start work on a non-active
surface just because the row exists in a parity matrix. Website is active until
its release gates pass; the founder advances the sequence or explicitly
authorizes narrowly scoped next-surface work during QA or waiting periods.
How this order relates to six-surface parity and the six-surface Free launch is
CX-009 in `audit/registers/contradictions.md`, awaiting the founder.

### 2.3 Mobile Release Definition

Mobile v1 is done only when:

- The public iOS app is released on the App Store.
- TestFlight QA has passed.
- App Store review blockers are resolved.
- Known release risks are documented.
- Privacy and support links are live.
- The app's Local trust boundary is verified.

Internal QA or TestFlight alone is not enough to move the primary development
focus from Mobile to Desktop.

### 2.4 Trust Modes

AGI has three user-visible trust modes:

| User label | Internal meaning                                           | User promise                                                                                                                                                                                                                                                                                                                                             |
| ---------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local      | Local runtime, local storage, local tools where available. | AGI does not silently send chats, files, tools, or developer sessions to BYOK or managed cloud.                                                                                                                                                                                                                                                          |
| BYOK       | User-owned provider key and direct provider route.         | AGI uses the selected provider/model with visible provider labels and disclosure.                                                                                                                                                                                                                                                                        |
| Cloud      | AGI-managed compute and provider access.                   | Free is open to every signed-in account with no end date (D-2026-12-01-01, which replaced the public alpha of 2026-06-27); paid acquisition remains waitlist/access-code gated. Metering, abuse, retention, deletion, and provider-term controls keep pace with Free usage. `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident-response kill-switch only. |

The original Local thread remains Local forever. Local to BYOK or Cloud is a
fork/continuation with selected context, secret scan, payload preview, provider
label, and user consent.

### 2.5 BYOK Native First

When BYOK is active and a provider/model offers native server tools, AGI should
prefer provider-native tools by default because users want OpenAI/Claude-level
capability parity.

This decision does not weaken the trust boundary. Native First means:

- Show provider and model before use.
- Show whether the tool is provider-native or AGI-local.
- Show retention/cost/capability disclosure before risky or new feature use.
- Ask for user consent before sending files, tool payloads, browser data,
  computer-use screenshots, or local workspace context to the provider.
- Fall back to AGI-local tools when native tools are unavailable or disabled.
- Never use native tools in Local mode.

### 2.6 Visual Parity

AGI targets workflow and capability parity, not proprietary copying.

Allowed:

- Similar information architecture.
- Similar feature availability.
- Similar user workflows.
- Similar control types when they are standard product conventions.
- AGI-owned visual language that feels competitive.

Not allowed:

- Copying proprietary code.
- Copying protected product assets.
- Copying product names or branding.
- Pixel-perfect imitation that confuses users about product origin.

### 2.7 Source Of Truth

Current product truth lives in `docs/product`. Historical docs and generated
reports are evidence only unless current docs explicitly promote them.

Completion claims require evidence. A feature is not complete because a component
exists, a route compiles, or a typecheck passes. A feature is complete only when:

- The user can perform the workflow in the UI or surface.
- The backend/runtime path works.
- The response/result is visible.
- Persistence and sync behavior match the trust boundary.
- Errors and unavailable states are handled.
- Tests or manual verification evidence exist.
- The parity ledger status is updated.

## 3. Competitive Reference Baseline

This baseline was re-verified on 2026-09-21. The source-backed chronology for
changes since July lives in
`docs/research/chatgpt-claude-ecosystem-delta-2026-09-21.md`; the latest vendor
comparisons are `docs/research/claude-chatgpt-comparison-2026-11-18.md` for ChatGPT and
Claude and `docs/research/assistant-comparison-2026-11-11.md` for Gemini and Perplexity. Older dated
research is historical evidence, not the current product target.

The reference products are:

- ChatGPT web, mobile, and desktop.
- ChatGPT Projects, Memory, Tasks, Canvas, files and Library, voice, unified
  search, data analysis, image generation/editing, apps/connectors, Work, and
  reusable plugins built from instructions plus apps/tools.
- OpenAI Codex app, CLI, IDE extension, Chrome extension, cloud tasks,
  automations, skills, plugins, worktrees, browser/computer use, generated
  artifacts, and code review.
- Claude web, mobile, and desktop.
- Claude Projects, Artifacts, inspectable Memory topics, connectors, MCP,
  computer use, Cloud work in the same home as Chat, and scheduled work.
- Claude Code CLI, Desktop Code tab, VS Code extension, Chrome integration,
  Remote Control, Routines, worktrees, permissions, hooks, skills, plugins,
  subagents, MCP, sessions, checkpointing, context compaction, and cloud sessions.

Current official application references checked for this PRD include:

| Area                                | Official source                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| ChatGPT release notes               | https://help.openai.com/en/articles/6825453-chatgpt-release-notes                                                |
| ChatGPT Projects                    | https://help.openai.com/en/articles/10169521-projects-in-chatgpt                                                 |
| ChatGPT Memory                      | https://help.openai.com/en/articles/8590148-memory-faq                                                           |
| ChatGPT connected apps              | https://help.openai.com/en/articles/11487775-connectors-in-chatgpt                                               |
| ChatGPT search                      | https://help.openai.com/en/articles/10056348-how-do-i-search-my-chat-history-in-the-chatgpt                      |
| ChatGPT Library                     | https://help.openai.com/en/articles/20001052                                                                     |
| ChatGPT subscription across devices | https://help.openai.com/en/articles/8980438-can-i-access-my-chatgpt-plus-or-pro-subscription-from-another-device |
| Claude release notes                | https://support.claude.com/en/articles/12138966-release-notes                                                    |
| Claude Cloud and host work          | https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile                      |
| Claude one Chat/work home           | https://support.claude.com/en/articles/16761823-claude-cowork-and-chat-are-one-claude                            |
| Claude search and Memory            | https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context |
| Claude connector split              | https://support.claude.com/en/articles/11725091-when-to-use-desktop-and-web-connectors                           |
| Claude computer use                 | https://support.claude.com/en/articles/14128542-let-claude-use-your-computer-in-cowork                           |

Developer-platform references checked for this PRD include:

| Area                       | Official source                                                              |
| -------------------------- | ---------------------------------------------------------------------------- |
| OpenAI Codex app           | https://developers.openai.com/codex/app/features                             |
| OpenAI Codex CLI           | https://developers.openai.com/codex/cli/features                             |
| OpenAI Codex IDE           | https://developers.openai.com/codex/ide/features                             |
| OpenAI Codex Chrome        | https://developers.openai.com/codex/app/chrome-extension                     |
| OpenAI Responses/tools     | https://developers.openai.com/api/docs/guides/tools                          |
| OpenAI function calling    | https://developers.openai.com/api/docs/guides/function-calling               |
| OpenAI file inputs         | https://developers.openai.com/api/docs/guides/file-inputs                    |
| OpenAI background mode     | https://developers.openai.com/api/docs/guides/background                     |
| OpenAI GPT Live voice      | https://developers.openai.com/api/docs/guides/live                           |
| OpenAI ChatKit             | https://developers.openai.com/api/docs/guides/chatkit                        |
| Claude Code Desktop        | https://code.claude.com/docs/en/desktop                                      |
| Claude Code VS Code        | https://code.claude.com/docs/en/vs-code                                      |
| Claude Code Chrome         | https://code.claude.com/docs/en/chrome                                       |
| Claude Code Remote Control | https://code.claude.com/docs/en/remote-control                               |
| Claude Code Routines       | https://code.claude.com/docs/en/routines                                     |
| Claude Code platforms      | https://code.claude.com/docs/en/platforms                                    |
| Claude Code model config   | https://code.claude.com/docs/en/model-config                                 |
| Claude API models          | https://platform.claude.com/docs/en/about-claude/models/overview             |
| Claude tool use            | https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview       |
| Claude server tools        | https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools   |
| Claude data retention      | https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention |
| Claude Managed Agents      | https://platform.claude.com/docs/en/managed-agents/overview                  |

The external Claude reference folder (`claude_reference`, kept outside the
repository) is evidence for product parity
research only. Do not copy proprietary assets from it.

The local Claude reference also includes a Claude Design-style visual workspace:
canvas, artboards, project files, prototype mode, and deck/design generation.
AGI treats this as a visual artifact/design workspace requirement inside the
existing Web/Desktop/Mobile artifact model, not as a seventh first-class surface
and not as permission to copy Claude assets, names, or layouts.

## 4. Product Principles

### 4.1 One Product, Six Surfaces

AGI is one product suite. A user should not feel like the Mobile app, Website,
Desktop app, CLI, Chrome extension, and VS Code extension are unrelated tools.
They may have different capabilities, but they should share:

- One account and one effective suite entitlement. A user does not buy or hold a
  separate subscription for each surface; Stripe, Apple, or Google may own the
  billing relationship, but all clients consume the same canonical entitlement.
- The same Local/BYOK/Cloud trust labels.
- The same provider/model naming rules.
- The same memory and privacy concepts.
- The same file and artifact vocabulary.
- The same permissions model for tools and external actions.
- The same visible limits and unavailable states.

That common product has two deliberately separate continuity domains:

- **Account Cloud:** Website, Mobile Cloud, Desktop Cloud, and eligible Chrome
  Managed Cloud share chats/messages, memory, projects, files/artifacts,
  connected tools/apps, OAuth connection metadata, settings, personalization,
  and subscription/entitlement state.
- **Host developer:** Desktop Code, CLI, and VS Code share local developer
  session IDs and transcripts, tools/extensions, permission decisions,
  repositories/files, and local authentication through the same trusted host
  runtime and operating-system credential store.

Desktop participates in both domains and keeps their trust labels visible. A
Cloud chat does not silently become a local developer session, local credentials
are never copied into account sync, and a cross-domain continuation requires an
explicit provenance-preserving handoff.

### 4.2 One Chat

AGI should not create a separate product route for "file chat" versus "normal
chat." Users should be able to start one chat and add files, references, images,
project context, tools, connectors, or artifacts as needed.

File-focused work is a state of a conversation, not a separate chat surface.

### 4.3 Capability Honesty

AGI should never claim that a model/provider can do something if capability
metadata does not prove it.

Examples:

- If a local model cannot call tools, hide or disable tool use for that route.
- If a provider does not support vision, do not accept image input for that
  route unless AGI adds a separate vision preprocessing path and labels it.
- If a hosted open model is routed through an aggregator, label the aggregator
  and actual upstream route when known.
- If provider retention is unknown, show "provider policy unknown" instead of
  inventing a privacy promise.

### 4.4 Trust Boundary Clarity

Every message, file, tool call, generated artifact, memory item, connector, and
browser/computer-use action must know which trust boundary it belongs to.

Users must be able to answer:

- Is this local?
- Which provider/model is used?
- Will this use my API key?
- Will AGI pay for this?
- Will a third party receive this file or prompt?
- Is this stored locally, synced, or provider-retained?
- Can I delete it?

### 4.5 Website First, One Suite

Website is the first release surface and the only active development focus until
its launch gates pass. Work then advances one surface at a time: Mobile,
Desktop, Chrome, CLI, and VS Code. Cross-surface connection work follows the
surface-specific acceptance pass; it does not run in parallel with unfinished
surface work. Website-first does not weaken the suite boundaries. Each phase
must extend and consume the canonical account, entitlement, conversation,
memory, tool, OAuth, file, context, and event contracts rather than create a
surface-owned copy. Desktop Cloud joins the account domain, while Desktop Code,
CLI, and VS Code join the host-owned developer domain.

Website v1 should prove AGI can ship a polished, privacy-clear, user-facing Cloud
product without pretending later native or developer surfaces are already
released.

The Desktop phase includes voice control of desktop applications and operating
system actions. Speech recognition, semantic intent and target selection, policy
authorization, user confirmation and native execution remain separate stages.
No probabilistic classifier may authorize a consequential action, and destructive
or difficult-to-reverse actions require the canonical confirmation surface.

## 5. Target Users And Personas

Three personas, one for each user segment this section named before 2026-12-05
(initial public users, developer users, power users and teams; Git history of
this file), in that order. Each is built only from what the
repository records: those segments, the audiences of the demo journeys
(`docs/product/demo-journeys.md`), the plan catalog (`BILLING_PLAN_PRICING` and
`BILLING_PLAN_CAPABILITY_TIERS` in `packages/contracts/types/src/billing-catalog.ts`),
the trust modes (section 2.4) and what Free gets on each surface (`commercial.md`).
A persona is a set of goals and jobs, not a person: the repository holds no user
research, so age, job title, location, income, segment size and revenue share are
unknown and are not invented here. Which persona matters most commercially is a
founder call (section 25). The end-to-end path of each persona, with the evidence
level of every step, is `demo-journeys.md`, "Persona journeys".

The public Free launch on all six surfaces, the founder's internal target of 2027-01-01 (charter of 2026-12-04), not yet announced
(`docs/runbooks/public-launch.md`, Dates and what they mean; Free itself is
already open, D-2026-12-01-01), serves P1 on every Cloud surface and on Mobile
Local, and P2 on Local and own key (`commercial.md`, "Free On Each Surface", and
the owner minimum it cites). P3 mostly holds paid plans, and no new paid
subscription is sold before 2027-01-01 (R-07 in
`docs/decisions/2026-11-28-recorded-founder-instructions.md`); an entitlement that
already exists resolves on every surface.

Secondary audiences who watch the demos but are not product personas:
technology reviewers and influencers (J3), and investors and buyers
(`demo-journeys.md`, opening paragraph).

### 5.1 P1 Privacy-Conscious Switcher

| Field            | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who              | Someone who uses ChatGPT, Claude or Gemini, is frustrated by model lock-in and cares where their data goes (section 5.1 before 2026-12-05; J1 audience "anyone switching from ChatGPT or Claude"; J6 audience "privacy-minded buyers").                                                                                                                                                                                                                                                                                                                     |
| Goals            | A familiar chat with answers that look finished; a free choice of model and provider; knowing where each chat and file goes; no payment to start.                                                                                                                                                                                                                                                                                                                                                                                                           |
| Context          | Uses a browser first and a phone second; reads privacy labels; may run a model on the phone with no account, and signs in for Cloud only when told what leaves the device.                                                                                                                                                                                                                                                                                                                                                                                  |
| Jobs to be done  | Ask everyday questions with sources (J1); chat with an on-device model on the phone with no sign-in (M-US-001); keep a project with instructions and files and get answers that use both (J4; five projects on Free, E34); have memory recall a saved fact (J4); search the web and upload within a daily count (D-2026-12-01-05); continue a chat on another device (`definition.md`, Continuity); hold a temporary chat that never reaches history or memory (J6); move a Local chat to Cloud only through a fork with preview and consent (section 7.4). |
| Surfaces         | Web, Mobile (Local and Cloud), Desktop (Cloud chat), Chrome side panel. Trust modes: Managed Cloud and, on Mobile, Local. The public Desktop has no Local chat outside AGI Code today (D-2026-09-15-04, inference stays Managed Cloud); whether PR-4 changes that is open (section 25).                                                                                                                                                                                                                                                                     |
| Plan             | Free, open to every signed-in account with no code or waitlist (D-2026-12-01-01); Local needs no paid plan (PR-4; the catalog prices `local-only` at zero).                                                                                                                                                                                                                                                                                                                                                                                                 |
| Must never see   | A Local chat or file sent anywhere without a fork and consent (`AGENTS.md` section 6); usage in credits (D-2026-12-01-09); a limit notice that leaves Upgrade as the only way on (D-2026-12-01-06); a locked model send anything (D-2026-12-01-04).                                                                                                                                                                                                                                                                                                         |
| Outside the plan | Image generation, Deep Research, connectors, AGI Work, scheduled tasks and video (`commercial.md`, "Not on Free on any surface"); each opens Upgrade, which names the plan in words (D-2026-12-03-01).                                                                                                                                                                                                                                                                                                                                                      |

### 5.2 P2 Developer

| Field           | Content                                                                                                                                                                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who             | A software developer who works in a terminal and an IDE (section 5.2 before 2026-12-05, which also called developers the eventual strongest audience; no research confirms that, so it is unknown).                                                                             |
| Goals           | Let an agent work on real repositories with any model, including a local one or their own key, and keep control of where code and credentials go.                                                                                                                               |
| Context         | Holds provider keys; works across terminal, IDE and desktop on one machine; expects Claude Code and Codex conventions (section 3).                                                                                                                                              |
| Jobs to be done | Run one agent session and resume it from the CLI, VS Code or Desktop AGI Code (`definition.md`, Continuity And Reuse Lock); review and accept diffs; work in worktrees; connect MCP servers, hooks and skills; approve risky commands; fork a session.                          |
| Surfaces        | CLI, VS Code, Desktop AGI Code; Chrome when a task needs the browser (section 14). Trust modes: Local and own key on every plan; Cloud developer turns on Premium and up (`developer_surfaces` in `BILLING_PLAN_CAPABILITY_TIERS`; whether Free gets them is open question 18). |
| Plan            | Free, or the catalog's `byok` tier priced at zero; Premium and up for Cloud turns.                                                                                                                                                                                              |
| Must never see  | A turn routed to Cloud without being asked; a credential copied into Cloud sync or a plaintext surface store (`definition.md`, Continuity And Reuse Lock); workspace content synced into app chats without a redacted handoff (section 13).                                     |

### 5.3 P3 Power User And Team

One persona with two roles: the paid individual who needs more than Free, and the
person who buys and governs the product for a team or company.

| Field           | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who             | Power users and teams (section 5.3 before 2026-12-05); J2 audience "professionals and teams", J5 audience "creators", J6 audience "business leads".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Goals           | Individual: stronger models, media, research and longer-running work in one place. Admin: give a team the product with shared controls and govern data, retention and spend.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Context         | Uses the product daily for work and produces documents, decks, sheets and images. The admin compares vendors on data handling and administration (`docs/product/enterprise-readiness.md`) and may need invoices rather than cards (`commercial.md`, Payment Guidance).                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Jobs to be done | Build office files that open (J2); generate and iterate images (J5; `image_generation`, paid plans); run Deep Research (`deep_research`, paid plans); delegate AGI Work and scheduled tasks (`agi_work`, Premium and up; D-2026-12-01-05); use connectors once released (`connectors`, paid plans; `CONNECTOR_RELEASE_STATE`); generate video (`video_generation`, Ultra and Enterprise). Admin: assign Standard and Premium seats, where only the workspace owner changes the bill (`definition.md`, Team seats); use team administration (`team_admin`); on Enterprise, audit logs and organization and provider policy (`enterprise_controls`; `commercial.md`, Enterprise Path), and single sign-on, which is Coming soon (D-2026-12-01-12). |
| Surfaces        | Web first (administration and billing are there), then Chrome, Desktop and Mobile; the CLI and VS Code where P2's jobs apply. Trust mode: Managed Cloud.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Plan            | Basic, Premium, Max or Ultra; Team, a Team Premium seat, or Enterprise (`BILLING_PLAN_PRICING`; prices live only in that catalog). None can be newly bought before 2027-01-01 (R-07).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Must never see  | Plan usage in credits (D-2026-12-01-09); purchased credits spent while usage credits are off (`commercial.md`, Allowance And Purchased Balance); a member's data reach a provider the organization's policy excludes (`commercial.md`, Enterprise Path).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## 6. Global Information Architecture

### 6.1 Universal Composer

Every chat-like surface should converge on one composer pattern:

- Input box.
- Plus/add control.
- File/attachment control.
- Model selector.
- Mic control.
- Send/stop control.
- Visible mode/provider label where routing matters.

Surface adaptations are allowed. The underlying concepts should remain stable.

### 6.2 Universal Chat Concepts

Every chat surface should support or explicitly gate:

- New chat.
- Recent chats.
- Temporary/private chat.
- Conversation title.
- Message streaming.
- Stop/cancel.
- Retry/regenerate.
- Edit/resend.
- Branch/fork.
- Copy.
- Feedback.
- Share/export where allowed.
- Attach files/images.
- Reference project files/sources.
- Show model/provider/mode labels.
- Show tool calls and results.
- Show generated artifacts.
- Show errors and recovery actions.

### 6.3 Universal Sidebar Concepts

Surfaces with a sidebar should include:

- Search.
- Collapse/expand.
- New chat.
- Projects.
- Artifacts.
- Recent chats.
- Feature links relevant to the surface.
- Account area with initials, name, workspace/account, and feedback affordance.

### 6.4 Universal Account Menu

The account menu must include:

- Settings.
- Language.
- Get help.
- Learn more.
- Logout.

### 6.5 Universal Settings Sections

The target top-level settings IA is:

- General.
- Account.
- Privacy.
- Billing.
- Usage.
- Capabilities.
- Connectors.
- AGI Code.
- AGI in Chrome.
- Extensions.
- Developer.

Not every surface needs every panel in v1, but the vocabulary and eventual IA are
locked.

## 7. Trust Modes And Data Flow

### 7.1 Local Mode

Local mode means:

- No AGI account required.
- Local storage by default.
- Local model/runtime where available.
- Local files remain local.
- Local tools run on local device or local host.
- No hidden provider/API/cloud call.
- No sync unless the user explicitly signs in and moves selected content into a
  synced app-chat boundary.

Local mode must fail closed. If a requested capability requires remote compute,
the app must show the requirement and offer a fork/continuation, not silently
route.

### 7.2 BYOK Mode

BYOK mode means:

- The user supplies the provider key or endpoint credentials.
- Prompts/files/tool payloads may go to the selected provider.
- AGI does not pay for the inference.
- AGI must label provider, model, endpoint class, and tool route.
- Provider retention/training terms must be disclosed from verified metadata or
  marked unknown.

BYOK cannot be treated as "private like Local." It is user-controlled provider
routing, not local execution.

### 7.3 Cloud Mode

Cloud mode means:

- AGI-managed provider access or AGI-managed compute.
- AGI pays or meters costs.
- User may need account, invite, billing, and abuse controls.
- Cloud Free is open to every signed-in account, with no invitation and no end
  date (D-2026-12-01-01, which replaced the public alpha of 2026-06-27). Paid
  upgrades remain waitlist/access-code gated, and
  `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident-response kill-switch only.
  Account, metering, and abuse controls keep pace with Free usage; billing and
  commercial readiness gate paid acquisition.

Public UI presents Managed Free as the Free plan, available after sign-in.
Upgrade entry presents the paid waitlist/access-code gate. Capacity-specific
access requests remain separate. The UI must not over-claim general
availability or SLA guarantees it cannot yet honor.

### 7.4 Trust Boundary Crossing

Crossing from Local to BYOK or Cloud requires:

1. User action to continue/fork.
2. Context selection.
3. Secret scan/redaction warning.
4. Payload preview.
5. Provider/model/route label.
6. Retention/cost disclosure.
7. Consent.
8. New branch/continuation, preserving the Local original.

## 8. Provider And Model Requirements

### 8.1 Provider Route Object

AGI must treat a route as:

```text
provider + endpoint class + model id + capability metadata + pricing metadata + privacy/retention claim + runtime health
```

Model name alone is not enough.

### 8.2 Capability Metadata

Each route needs metadata for:

- Text input/output.
- Image input.
- Audio input/output.
- File input.
- Video input/output where relevant.
- Function/tool calling.
- Parallel tool calls.
- Tool search/deferred tool loading.
- JSON/structured output.
- Reasoning/thinking/effort controls.
- Prompt caching.
- Context length.
- Max output.
- Code execution.
- Computer use.
- Web search/fetch.
- File search/RAG.
- Remote MCP.
- Local shell support.
- Streaming format.
- Background mode.
- Stateful server conversation support.
- Retention/storage defaults.
- Cost/pricing units.
- Rate limits and health.

### 8.3 Provider Groups

The long-term provider setup should group routes as:

1. Direct provider keys:
   - OpenAI.
   - Anthropic.
   - Google.
   - xAI.
   - Mistral.
   - DeepSeek.
   - Qwen/Alibaba Model Studio.
   - Kimi/Moonshot.
   - Z.ai/GLM.
   - Bedrock.
2. Hosted open-model APIs:
   - OpenRouter.
   - NVIDIA NIM.
   - Groq.
   - Hugging Face Inference Providers.
   - Replicate.
3. Local runtimes:
   - Ollama.
   - LM Studio.
   - llama.cpp.
   - vLLM.
   - Text Generation Inference.
   - MLX/Apple Silicon routes.
4. AGI Managed Cloud:
   - Free is open to every signed-in account (D-2026-12-01-01); paid
     acquisition is waitlist/access-code gated.
     `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is a kill-switch only.

### 8.4 OpenAI-Specific Requirements

For OpenAI direct BYOK:

- Prefer the current Responses API for new OpenAI-native capability when route
  metadata supports it.
- Preserve Chat Completions fallback for OpenAI-compatible providers and older
  flows.
- Use `store: false` for Local/BYOK privacy-preserving calls where supported and
  appropriate.
- Treat background mode as non-ZDR because it requires stored response data.
- Track `previous_response_id`/conversation state consistently; do not mix state
  strategies in one conversation.
- Persist tool call/output turns, not only final text.
- Use strict schemas for safety-critical tools.
- Treat OpenAI built-in tools, local AGI tools, and remote MCP tools as separate
  execution classes with separate disclosures.

### 8.5 Anthropic-Specific Requirements

For Anthropic direct BYOK:

- Use Messages API semantics for custom agent loops.
- Distinguish client tools from server tools.
- Client tools return `tool_use` and require AGI to execute and return
  `tool_result`.
- Server tools return `server_tool_use` and execute on Anthropic infrastructure.
- Handle `pause_turn` continuation for long-running server tools.
- Preserve thinking blocks where required for tool-use continuity.
- Use model/capability metadata from official Models API/docs, not guessed model
  IDs.
- Treat code execution, Files API, Managed Agents, MCP connectors, and agent
  skills as non-ZDR or special-retention features unless official metadata says
  otherwise.

### 8.6 Tool Search

Tool search/deferred tool loading is a core AGI requirement. Large tool catalogs
must not be dumped into every prompt.

AGI should implement provider-neutral tool discovery:

- Start with a small default tool set.
- Search/load tools when relevant.
- Expose provider-native tool search where supported.
- Preserve tool source, permission, schema version, and retention label.
- Support local fallback for providers without native tool search.

## 9. Shared Agent Harness Requirements

The same conceptual harness must power every surface, even if implementation
details differ.

### 9.1 Sessions

A session must include:

- Session id.
- Surface.
- User/account state when applicable.
- Trust mode.
- Provider route.
- Model route.
- Project/workspace context.
- Messages and tool events.
- Attachments and generated files.
- Memory references.
- Artifact references.
- Approval state.
- Cancellation/interruption state.
- Sync scope.

### 9.2 Conversation Branching

AGI must support branches/forks because:

- Local to BYOK must preserve the original Local thread.
- Users need safe alternate attempts.
- Developers need multi-track debugging.
- Cloud handoff must not overwrite local context.

Branch metadata must record:

- Source session.
- Selected context.
- Trust boundary change.
- Provider/model change.
- Redaction result.
- User consent time.

### 9.3 Tool Events

Tool events must be persisted as first-class items:

- Tool name.
- Tool source: AGI local, provider-native, remote MCP, connector, browser,
  computer use, shell.
- Arguments or redacted preview.
- Approval state.
- Execution result.
- Error.
- Duration.
- Provider/runtime used.
- Retention/storage label.

### 9.4 Files

Files must have:

- File id.
- Name.
- MIME/type.
- Size.
- Source.
- Surface.
- Trust mode.
- Storage location.
- Scan/redaction status.
- Provider-upload status.
- Deletion behavior.
- Artifact relationship if generated.

### 9.5 Artifacts

Artifacts must have:

- Artifact id.
- Title.
- Type.
- Source message/tool/session.
- Generated files.
- Preview renderer.
- Source view where applicable.
- Version history.
- Copy/download/export actions.
- Share/publish state.
- Error-fix loop.
- Retention/delete behavior.

### 9.6 Memory

Memory must distinguish:

- Saved user memory.
- Chat-history reference.
- Project memory.
- Temporary chat exclusion.
- Imported memory from other AI providers.
- Surface-specific local memory.

Temporary chats must not update or reference memory unless the user explicitly
changes that behavior.

### 9.7 Approvals

Approval prompts must be used for:

- Local to BYOK/Cloud crossing.
- External connector writes.
- Browser actions on new/sensitive domains.
- Computer-use actions with real-world consequences.
- Shell/network/file operations outside safe defaults.
- Sending files/screenshots/local workspace context to a provider.
- Cloud spend or usage-credit actions.

Approval prompts must show the action, target, provider/tool, risk, scope, and
available choices.

## 10. Mobile V1 PRD

Mobile is the second release surface. Mobile implementation becomes active after
Website release readiness, unless the founder explicitly says otherwise.

### 10.1 Mobile V1 Goal

Ship a polished iOS app publicly on the App Store that proves AGI's Local-first
privacy thesis, includes honest Free Cloud access, and creates demand for gated
paid upgrades.

Mobile v1 is not expected to be the deepest AGI surface. It must be reliable,
privacy-clear, and released.

### 10.2 Mobile V1 Scope

Mobile v1 must include:

- Native app shell.
- First-run onboarding.
- Local mode explanation and setup.
- On-device Local LLM chat path where supported by the current app/runtime.
- Unified chat composer.
- Basic model selector for available local model routes.
- Chat history local to the app.
- Attachment-ready controls with honest unavailable states.
- Mic/dictation-ready control with honest unavailable states if not fully live.
- Cloud sign-in entry (Free for every account; no waitlist for Free access).
- No purchase, upgrade, top-up or restore control: Mobile v1 sells nothing in the
  app (`nativePurchases: false` in
  `apps/mobile/src/features/billing/storePurchases.json`, owner deferral
  2026-11-10). When store purchase is turned on it carries no waitlist or access
  code (owner decision 2026-10-19).
- Profile/settings/privacy basics.
- Support, privacy policy, and delete/export/account paths as required for
  release.
- QA and App Store readiness.

Mobile v1 should not publicly promise:

- Broad AGI Managed Cloud.
- Unlimited compute credits.
- Full developer-surface BYOK provider tooling.
- Mobile BYOK in v1.
- Full developer agent capabilities.
- Full artifact generation parity.
- Full connector/app directory parity.

Mobile BYOK is not part of Mobile v1. The public Mobile path is small on-device
Local LLM chat plus Free Cloud after sign-in. Free Cloud requires a signed-in
Free entitlement before any hosted request; paid-only capabilities additionally
require a paid entitlement. Mobile v1 cannot sell one; an entitlement bought on
the Web resolves on Mobile.

### 10.3 Mobile V1 Non-Goals

Mobile v1 does not need to ship:

- CLI-like agent workflows.
- Worktrees.
- Local desktop computer use.
- Chrome browser automation.
- VS Code integration.
- Full connector directory.
- Full billing/usage-credit purchase path.
- Team/admin console.
- Heavy local document generation.
- Full Claude/ChatGPT project collaboration.

These remain suite requirements for later surfaces.

### 10.4 Mobile User Stories

#### M-US-001: First-Time Local User

As a user, I can install AGI, understand that Local mode keeps work on my device,
select or install an available local model route, and start chatting without
creating an AGI account.

Acceptance criteria:

- The onboarding explains Local mode in plain language.
- The user is not forced to sign in for Local.
- The app shows whether a local model is available.
- The app handles no-model state with setup guidance.
- The first chat does not call BYOK or Cloud routes.

#### M-US-002: Cloud Sign-In User

As a user, I can sign in to unlock Free Cloud without being misled about what
it promises.

Acceptance criteria:

- Sign-in entry is visible from the Cloud toggle/model picker.
- Cloud is presented as the Free plan (D-2026-12-01-01), with no
  general-availability or service-level claim.
- Failed sign-in attempts produce a helpful error.
- A successful sign-in unlocks eligible Free Cloud routes immediately; paid
  capabilities still require an existing paid entitlement or a gated upgrade.
- Cloud use is not silently mixed into Local chats.

#### M-US-003: Returning Chat User

As a user, I can reopen AGI, see recent local chats, continue a chat, and know
which mode/provider is being used.

Acceptance criteria:

- Recent chats appear after relaunch.
- Chat titles are generated or editable.
- The active trust mode is visible.
- Temporary/private chats are clearly marked if supported.
- Errors do not erase chat history.

#### M-US-004: File-Oriented User

As a user, I can start a normal chat and add a file or image when the selected
route supports it, without switching into a separate file-chat product.

Acceptance criteria:

- File/image controls are present.
- Unsupported file types or unsupported routes show clear disabled states.
- Selected files show chips/previews.
- Removing a file before send works.
- Sending a file cannot cross Local to BYOK/Cloud without consent.

#### M-US-005: Voice User

As a user, I can use the mic affordance for dictation or see exactly why voice is
not available yet.

Acceptance criteria:

- Mic button exists.
- The app distinguishes dictation from live voice conversation.
- Permission prompts use native iOS expectations.
- Transcript/edit-before-send exists for dictation.
- If live voice is not v1, the app says unavailable without broken controls.

#### M-US-006: Privacy-Conscious User

As a user, I can inspect privacy settings, understand what is local, export or
delete data where applicable, and avoid training/retention surprises.

Acceptance criteria:

- Privacy screen exists.
- Local data behavior is explained.
- Cloud sign-in behavior (Free for every account, no Free waitlist) and the separate
  paid upgrade gate are explained.
- No BYOK option is shown; Mobile v1 has no BYOK (`definition.md`, Surface Roles).
- Data export/delete/account paths are present or clearly scoped.

### 10.5 Mobile Onboarding Requirements

Requirement IDs:

| ID        | Requirement                                                                 | Acceptance                                                                     |
| --------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| M-ONB-001 | First launch shows AGI brand, Local-first positioning, and privacy summary. | User can proceed without account.                                              |
| M-ONB-002 | Onboarding explains the two Mobile modes, Local and Cloud.                  | No BYOK option appears (Mobile v1 has no BYOK, `definition.md` Surface Roles). |
| M-ONB-003 | Local model readiness is checked.                                           | App shows installed/available/unavailable state.                               |
| M-ONB-004 | User can enter main chat after onboarding.                                  | First chat opens to the unified composer.                                      |
| M-ONB-005 | Cloud sign-in entry is reachable.                                           | Sign-in flow does not block Local use.                                         |

### 10.6 Mobile Chat Requirements

| ID         | Requirement                                                        | Acceptance                                                                                                            |
| ---------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| M-CHAT-001 | Empty state includes input, plus, file, model selector, mic, send. | Controls fit on mobile and do not overlap.                                                                            |
| M-CHAT-002 | Sending a Local message uses only the selected local route.        | Network/provider calls are not made for Local inference unless explicitly part of local runtime setup and documented. |
| M-CHAT-003 | Streaming response is visible.                                     | User sees running state and can stop.                                                                                 |
| M-CHAT-004 | Stop/cancel works.                                                 | Interrupted state is recorded and UI recovers.                                                                        |
| M-CHAT-005 | Message actions include copy and retry at minimum.                 | Actions work after app reload.                                                                                        |
| M-CHAT-006 | Chat history persists locally.                                     | Relaunch restores recent chats.                                                                                       |
| M-CHAT-007 | Mode/provider label is visible.                                    | User can tell Local or Cloud state before sending.                                                                    |
| M-CHAT-008 | Error states are readable.                                         | No silent failure; no erased messages.                                                                                |

### 10.7 Mobile Composer Requirements

| Control        | V1 behavior                                                         |
| -------------- | ------------------------------------------------------------------- |
| Text input     | Multi-line capable, keyboard-safe, sends on explicit action.        |
| Plus           | Opens action sheet with file/photo/camera/tools/unavailable states. |
| File           | Opens file picker or explains unsupported route/type.               |
| Model selector | Shows available local routes first; gated routes labeled.           |
| Mic            | Starts dictation or shows voice setup/unavailable state.            |
| Send/stop      | Send when idle; stop while running.                                 |

The composer must not resize or overlap badly on small devices. It must support
dark and light appearance.

### 10.8 Mobile Model Selector Requirements

| ID          | Requirement                                                     | Acceptance                                                                    |
| ----------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| M-MODEL-001 | Selector reads model/provider catalog or mobile route metadata. | No invented model IDs in UI.                                                  |
| M-MODEL-002 | Local models show availability.                                 | Installed, downloadable, unavailable, or runtime-offline states are distinct. |
| M-MODEL-003 | Locked Cloud models are labeled sign-in required.               | User cannot accidentally start Cloud.                                         |
| M-MODEL-004 | The selector lists no BYOK route in Mobile v1.                  | No provider-key entry or own-key model appears (`definition.md` Mobile).      |
| M-MODEL-005 | Unsupported capabilities are visible.                           | File/image/tool controls respond to selected model capability.                |

### 10.9 Mobile Files And Images Requirements

| ID         | Requirement                                                          | Acceptance                                                 |
| ---------- | -------------------------------------------------------------------- | ---------------------------------------------------------- |
| M-FILE-001 | User can select a file/image when route supports it.                 | Attachment chip appears with name/type/size.               |
| M-FILE-002 | Unsupported route shows reason.                                      | User sees "not supported by selected model" or equivalent. |
| M-FILE-003 | Local files do not leave device in Local mode.                       | Trust-boundary test verifies no hidden provider send.      |
| M-FILE-004 | User can remove attachment before send.                              | Removed file is not included in payload.                   |
| M-FILE-005 | Image input is supported only if selected route/runtime supports it. | No fake vision claim.                                      |

### 10.10 Mobile Voice Requirements

| ID          | Requirement                                    | Acceptance                                           |
| ----------- | ---------------------------------------------- | ---------------------------------------------------- |
| M-VOICE-001 | Mic button exists in composer.                 | Visible and accessible.                              |
| M-VOICE-002 | Dictation flow requests microphone permission. | Native permission state handled.                     |
| M-VOICE-003 | Dictated text can be edited before send.       | User can cancel or send.                             |
| M-VOICE-004 | Live voice mode is separate from dictation.    | If unavailable, UI labels it unavailable.            |
| M-VOICE-005 | Voice privacy is documented.                   | User knows whether audio is local or provider/cloud. |

### 10.11 Mobile Cloud Sign-In Requirements

| ID          | Requirement                             | Acceptance                                                |
| ----------- | --------------------------------------- | --------------------------------------------------------- |
| M-CLOUD-001 | Sign-in screen exists.                  | User can sign in to unlock Cloud.                         |
| M-CLOUD-002 | Sign-in unlocks Free Cloud immediately. | No invite code or waitlist step for eligible Free routes. |
| M-CLOUD-003 | Cloud is presented as the Free plan.    | No general-availability/SLA over-claim.                   |
| M-CLOUD-004 | Cloud access is entitlement-scoped.     | Cloud features remain gated to the account's plan tier.   |
| M-CLOUD-005 | Cloud cannot hijack Local chats.        | Cloud continuation is a fork/branch.                      |

### 10.12 Mobile Settings Requirements

Mobile v1 settings must include at minimum:

- Profile/account entry.
- Local privacy explanation.
- Cloud sign-in/subscription status.
- Data controls.
- Appearance.
- Model/local runtime controls.
- Voice permission/status.
- Notifications permission/status.
- Help/support.
- Learn more.
- Logout if signed in.

Mobile settings can defer full Desktop settings IA, but labels should align with
the suite-wide settings vocabulary.

### 10.13 Mobile Privacy Requirements

| ID         | Requirement                                             | Acceptance                                  |
| ---------- | ------------------------------------------------------- | ------------------------------------------- |
| M-PRIV-001 | Local mode privacy statement is in onboarding/settings. | User can find it after onboarding.          |
| M-PRIV-002 | No account required for Local.                          | App does not block Local chat behind login. |
| M-PRIV-003 | Local chat data location is explained.                  | User understands local storage scope.       |
| M-PRIV-004 | Cloud is never described as local.                      | Every Cloud answer carries its Cloud label. |
| M-PRIV-005 | Cloud sign-in explains data may leave device when used. | Consent before Cloud send.                  |

### 10.14 Mobile App Store Requirements

Before public release:

- App name, subtitle, screenshots, description, support URL, privacy policy URL,
  age rating, and app category are complete.
- Privacy nutrition labels match actual data behavior.
- Login is not required for core Local functionality unless technically
  unavoidable and approved.
- Any payments/subscriptions are either absent or compliant.
- Cloud sign-in wording distinguishes available Free routes from paid
  upgrades.
- App handles offline/no-model/no-permission states.
- Crash-free QA threshold is acceptable (the threshold is unknown: no
  document sets one).
- TestFlight external testing has passed.

### 10.15 Mobile QA Matrix

Minimum QA scenarios:

| Scenario                      | Expected result                                  |
| ----------------------------- | ------------------------------------------------ |
| Fresh install, no account     | User reaches Local chat.                         |
| Fresh install, no local model | User sees setup/unavailable guidance.            |
| Local text prompt             | Response uses Local route only.                  |
| Stop generation               | Stream stops cleanly.                            |
| Relaunch app                  | Recent local chat is visible.                    |
| Attach unsupported file       | User sees capability error.                      |
| Tap mic with no permission    | Permission prompt or unavailable state appears.  |
| Cloud sign-in                 | Sign-in success/failure states work.             |
| Failed sign-in                | Clear error.                                     |
| Successful sign-in            | Cloud unlocks immediately at the account's tier. |
| Toggle dark/light             | UI remains legible.                              |
| Offline mode                  | App fails gracefully.                            |

## 11. Website Requirements

Website is first in development order and is publicly served. Its role: explain
AGI, sign people up to Free, run the signed-in Cloud app (chat, projects, memory,
files, artifacts, account, billing), carry the legal and support pages, and send
people to the other surfaces only when those are obtainable. Web has no Local and
no own-key chat (`definition.md`, Surface Roles). The earlier rule that Web must
not launch a full Cloud chat product was superseded when Free opened to every
account (D-2026-12-01-01); the controls it waited for now keep pace with Free use
(`definition.md`, Launch Lock).

| ID          | Requirement                                                                                                    | Acceptance                                                                                                                                              | Owner                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| W-ACC-001   | A new person can sign up and land on Free with no code or waitlist.                                            | Sign-up, the age check and first sign-in end in the chat on the Free plan; no access code is asked.                                                     | D-2026-12-01-01; section 23.4                                                                |
| W-ACC-002   | Sign-out and sign-in again work.                                                                               | After sign-out a protected page redirects to sign-in; after sign-in the same account and history return.                                                | section 23.4                                                                                 |
| W-CHAT-001  | A Free turn streams and settles.                                                                               | A prompt shows streaming text, then a settled answer that survives reload.                                                                              | section 23.4; `commercial.md`, Free On Each Surface                                          |
| W-CHAT-002  | The picker offers only the models the plan may use; other models show the plan that unlocks them.              | A locked model is visible with its plan name, and choosing it sends no request.                                                                         | D-2026-12-01-04                                                                              |
| W-PLAN-001  | The pricing page shows the plans and prices from the catalog.                                                  | Every plan name and price on `/pricing` equals `BILLING_PLAN_PRICING`; no page says "unlimited" (a limit the catalog leaves open reads "No set limit"). | `packages/contracts/types/src/billing-catalog.ts`; `definition.md`, Entitlements             |
| W-PLAN-002  | Upgrade shows the paid plans above the user's plan, in words, and ends at the waitlist until purchasing opens. | From Free, Upgrade lists the paid plans with benefits in words and no usage counts; continuing reaches the waitlist, not checkout, while R-07 holds.    | D-2026-12-03-01; R-07; `apps/web/lib/server/billing-waitlist-access.ts`                      |
| W-PLAN-003  | Free usage shows Upgrade only, and a limit notice names when usage resets.                                     | The Free usage screen has no meter or credit figure; the limit notice names a reset time and offers a way on besides Upgrade.                           | R-05; D-2026-12-02-06; D-2026-12-01-06; D-2026-12-01-09                                      |
| W-SURF-001  | The site's per-surface status matches what can be obtained.                                                    | Each surface marked "Available now" has a public build a visitor can install; every other surface reads "Coming soon".                                  | `definition.md`, Current Code Position; `SURFACE_STATUS` in `apps/web/lib/surface-status.ts` |
| W-LEGAL-001 | Privacy, terms, refund policy and accessibility pages are reachable from every public page.                    | The footer links to `/privacy`, `/terms`, `/refund-policy` and `/accessibility`, and each returns a page.                                               | unknown: no decision names the footer set; the pages exist under `apps/web/app/`             |
| W-SUP-001   | Help, the support assistant and direct email are reachable.                                                    | `/help` and `/support` load; the support widget opens unless its kill switch is set; the account menu reaches the support email in two clicks.          | Decision 26 in `docs/decisions/README.md`                                                    |

## 12. Desktop Requirements

Desktop is third in development order and eventually the deepest surface.

Desktop's role:

- Local-private compute host.
- Rich chat app.
- BYOK provider setup inside AGI Code only (the Electron shell accepts no provider key).
- Local files.
- MCP/connectors.
- Artifacts.
- Browser/computer use approvals.
- AGI Code workflows.
- Native bridge for Chrome and other surfaces.
- Cloud sign-in entry (Free for every account).

The public Desktop is the Electron shell, and its window shows the hosted web app
(`AGENTS.md` section 5), so its Cloud chat meets the Website requirements above.
Local and own-key work on Desktop runs only in AGI Code, through the host runtime
shared with the CLI; the Electron shell accepts no provider key (Decision 19 in
`docs/decisions/README.md`) and has no Local chat outside AGI Code
today (D-2026-09-15-04: inference stays Managed Cloud). Whether PR-4 in
`knowledge-base/10-requirements/principles.md` changes that is open (section 25).

| ID          | Requirement                                                                     | Acceptance                                                                                                                                                       | Owner                                                                    |
| ----------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| DT-ACC-001  | A Free account signs in inside the Desktop window and reaches Cloud chat.       | From a fresh install, sign-in ends in the Cloud chat on the Free plan.                                                                                           | `commercial.md`, Free On Each Surface; section 23.4                      |
| DT-CHAT-001 | A Free Cloud turn streams and settles in the Desktop window.                    | As W-CHAT-001, in the Electron window.                                                                                                                           | section 23.4                                                             |
| DT-CODE-001 | AGI Code runs a session on a Local model or the person's own key on every plan. | With no paid plan, an AGI Code session on a Local model or own key answers and edits files in an approved folder.                                                | `commercial.md`, Free On Each Surface (owner minimum)                    |
| DT-CODE-002 | AGI Code sessions are the same sessions the CLI and VS Code see.                | A session started in Desktop AGI Code resumes by its ID from the CLI on the same machine, and the reverse.                                                       | `definition.md`, Continuity And Reuse Lock                               |
| DT-CODE-003 | Cloud chat and AGI Code stay separate trust domains.                            | No Cloud chat appears as a developer session or the reverse without an explicit handoff that shows a preview and asks consent.                                   | `definition.md`, Continuity And Reuse Lock                               |
| DT-REL-001  | The site offers Desktop only once a signed installer is published.              | `SURFACE_STATUS.desktop`, a hand-set constant, stays Coming soon and the site offers no Desktop download until the release API lists a verified installer asset. | `definition.md`, Current Code Position; `apps/web/lib/surface-status.ts` |

The scope below is the longer-term Desktop target. It is not yet written as
testable requirements; its acceptance criteria are unknown:

- Sidebar with search, new chat, projects, artifacts, recents, account.
- Full settings IA.
- Model/provider selector with capability metadata.
- MCP server config/logs.
- Connectors directory and permissions.
- Computer use controls.
- Browser use controls.
- Scheduled tasks/routines.
- Durable AGI Work and AGI Code task surfaces inside the same product home.

Desktop Code, CLI, and VS Code are one Local/BYOK developer ecosystem. They must
support native provider tools when the user enables them and capability metadata
proves support. Provider and tool credentials are owned by the shared host
credential broker and operating-system keychain; Electron, CLI, and VS Code
reference that owner instead of storing separate copies. Consumer Desktop Cloud
chat does not inherit those credentials.

## 13. CLI Requirements

CLI is fifth in development order.

CLI's role:

- Developer agent engine.
- Terminal-native chat and execution.
- Local/BYOK/Cloud-gated modes.
- Sessions/resume/branch.
- Permissions.
- Shell/tool execution.
- MCP/plugins/skills/hooks.
- Subagents.
- Review flows.
- Workspaces/worktrees.
- Cloud developer turns on Premium and up (`developer_surfaces` in
  `BILLING_PLAN_CAPABILITY_TIERS`).

The CLI is publicly released (D-2026-12-01-11) and is the canonical local
developer-session host for VS Code and Desktop AGI Code (`definition.md`,
Surface Roles).

| ID           | Requirement                                                                     | Acceptance                                                                                                                                      | Owner                                                       |
| ------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| CLI-ACC-001  | `agi login` signs in to the account.                                            | The command completes the device sign-in and `agi usage` then shows the account's plan.                                                         | section 23.4; `commercial.md`, Free On Each Surface         |
| CLI-RUN-001  | A turn runs on a Local model or the person's own key on every plan.             | With a Free account, a turn with a Local provider and model, and one with an own provider key, each stream an answer.                           | `commercial.md`, Free On Each Surface (owner minimum)       |
| CLI-RUN-002  | A Cloud turn below Premium is refused with the plan that includes it, in words. | A Free account's Cloud turn ends with a message naming the plan, not a bare HTTP error.                                                         | section 23.4, Errors; `developer_surfaces`                  |
| CLI-USE-001  | Usage shows a percentage and reset time, never credits, for plan usage.         | `agi usage` on a Free account shows no credit meter and no Add credits link.                                                                    | D-2026-12-01-09; D-2026-12-02-06                            |
| CLI-SES-001  | Sessions resume and fork.                                                       | Resuming appends to the same session ID; forking creates a new ID with the source recorded.                                                     | `definition.md`, Continuity And Reuse Lock                  |
| CLI-SAFE-001 | A destructive command the never-run floor recognises never runs.                | Each spelling the floor lists is refused in every mode, bypass and full-auto included; other spellings are contained by the default OS sandbox. | E33 in `docs/decisions/2026-12-04-engineering-decisions.md` |
| CLI-SYNC-001 | Workspace content never reaches app chat or Cloud without an explicit handoff.  | No CLI session appears in account history; a handoff shows a redacted preview and asks consent first.                                           | `definition.md`, Surface Roles; section 9.2                 |

The remaining CLI scope (interactive TUI, non-interactive exec, slash commands,
approval modes, tool call trace, image and file input, web search, MCP server
management, hooks and skills) has no written acceptance criteria yet (unknown);
`apps/cli` is its code owner.

## 14. Chrome Extension Requirements

Chrome Extension is fourth in development order.

Chrome's role:

- Browser context.
- Page capture.
- Logged-in browser workflows.
- Native bridge to Desktop/CLI runtime.
- Site permissions.
- Automation with high-risk confirmations.

Chrome is Cloud-only, keeps its local conversation store authoritative, and
mirrors a conversation to the account only when every turn ran in Managed Cloud
(Decision 4 in `docs/decisions/README.md`). Free keeps Cloud chat in Chrome (E35).

| ID          | Requirement                                                            | Acceptance                                                                                                                                               | Owner                                                        |
| ----------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| CE-ACC-001  | The Store build signs in with its Store identity.                      | The extension installed from the Chrome Web Store signs in to production and shows the account's plan.                                                   | section 23.4; blocker 35 in `audit/blockers/`                |
| CE-CHAT-001 | A Free Cloud turn streams and settles in the side panel.               | As W-CHAT-001, in the side panel.                                                                                                                        | E35; section 23.4                                            |
| CE-SYNC-001 | An all-Managed-Cloud conversation appears on the other Cloud surfaces. | A conversation whose turns all ran in Managed Cloud is listed on the web and can be continued there; one with any Local, own-key or unknown turn is not. | Decision 4 in `docs/decisions/README.md`                     |
| CE-LIM-001  | At a plan limit the panel shows a one-line notice with the reset time. | The notice names when usage resets, offers nothing Chrome does not have (no own-key offer), and is not covered by other panel content.                   | D-2026-12-01-06; `experience-contract.md` section 2, item 13 |
| CE-PAGE-001 | Page content is treated as untrusted data.                             | Instructions inside a page never change a permission, a policy or a credential; page data never enters global memory or synced chat by default.          | `AGENTS.md` section 6                                        |

The remaining Chrome scope (connected and native host status, page capture,
ask and act modes, per-site allow and deny prompts, allowlist and blocklist,
history access only by explicit request, file URL guidance, high-impact action
confirmation) has no written acceptance criteria yet (unknown); `apps/extension`
is its code owner.

## 15. VS Code Extension Requirements

VS Code Extension is sixth in development order.

VS Code's role:

- IDE-native AGI assistant.
- File/selection context.
- Diff review.
- Terminal/task bridge.
- Local/BYOK developer workflows.
- Cloud developer turns on Premium and up, as the CLI.

VS Code is a thin client over the CLI-hosted developer session, one runtime
process per trusted workspace (`definition.md`, Surface Roles); it keeps no
execution or persistence owner of its own.

| ID          | Requirement                                                                                              | Acceptance                                                                                                                    | Owner                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| VS-RUN-001  | A session runs on a Local model, or on the person's own key where the CLI host holds one, on every plan. | With a Free account, a Local turn in the VS Code panel streams an answer.                                                     | `commercial.md`, Free On Each Surface (owner minimum) |
| VS-SES-001  | VS Code shows the same sessions and discovered extensions as the CLI for the same workspace.             | A session started in the CLI is listed and resumable in VS Code; the skills, MCP servers and hooks listed match `agi`'s list. | `definition.md`, Continuity And Reuse Lock            |
| VS-USE-001  | Plan usage shows as a percentage and reset time, never credits.                                          | A Free account's status shows no credit figure.                                                                               | D-2026-12-01-09                                       |
| VS-SYNC-001 | Workspace content never syncs into app chats without an explicit handoff.                                | No VS Code session appears in account history; a handoff shows a redacted preview and asks consent first.                     | `definition.md`, Surface Roles                        |

The remaining VS Code scope (sidebar and chat participant, model and approval
selectors, file and selection references, diagnostics context, terminal output
capture, inline diff with accept and reject per hunk, conversation history) has no
written acceptance criteria yet (unknown); `apps/extension-vscode` is its code
owner.

## 16. Settings Requirements

### 16.1 General

General settings must include:

- Profile.
- Full name.
- What AGI should call the user.
- Work description.
- Instructions for AGI.
- Preferences.
- Voice.
- Voice speed.
- Notifications.
- Response/completion preferences.
- Code preferences.
- Code permission requests.
- Emails from AGI Code.
- On the web.
- Dispatch.
- Dispatch messages.

Appearance settings are their own page (owner decision, 2026-11-19) and must include:

- Theme.
- Accent colour.
- Contrast.
- Motion.
- Chat font.
- Chat text size.
- Code wrapping.
- Code theme.

### 16.2 Account

Account settings must include:

- Log out of all devices.
- Delete account.
- Subscription cancellation warning before delete when applicable.
- Organization ID when applicable.
- Active sessions.
- Device.
- Location.
- Created.
- Updated.

### 16.3 Privacy

Privacy settings must include:

- Location.
- Metadata.
- Help improve AGI.
- Data export.
- Shared chats.
- Memory preferences.
- Search/reference chats.
- Generate memory from chat history.
- View/manage memory.
- Import memory from other AI providers.

### 16.4 Billing

Billing settings must include:

- Current plan.
- Adjust plan.
- Stripe/payment link where applicable.
- Invoices.
- Date due.
- Total.
- Status.
- Action.

No new paid subscription or upgrade is sold before 2027-01-01 (R-07); until the
founder opens purchasing, checkout ends at the waitlist or needs an access code
(`commercial.md`, Paid Acquisition Gate).

### 16.5 Usage

| ID         | Requirement                                                                                                                     | Acceptance                                                                                                                                                | Owner                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| U-USE-001  | A paid plan's usage shows each active window as a percentage used and its reset time.                                           | The screen lists the current session (absent on Ultra), the rolling week and the billing period, each with a percentage and a reset time.                 | D-2026-12-01-09; `packages/contracts/types/src/managed-usage-limits.ts` |
| U-USE-002  | No client receives or can reconstruct plan allowance units, provider cost or the unit-to-currency conversion.                   | The usage response for a plan carries percentages and reset times only; no plan figure is shown in credits.                                               | D-2026-12-01-09; `definition.md`, Billing and Usage                     |
| U-USE-003  | A Free account's usage screen shows Upgrade only where a plan can be bought or its waitlist joined.                             | On Web and Desktop the Free usage screen shows Upgrade and no meter. Chrome has no usage screen. Mobile shows the plan and reset time (open question 14). | R-05; D-2026-12-02-06; `commercial.md`, Free Plan                       |
| U-CRED-001 | Purchased credits, their balance, the spend limit and auto reload appear only for an account billed by Stripe, Apple or Google. | Any other account sees who manages its credits instead; purchased credits are never spent while usage credits are off.                                    | `commercial.md`, Allowance And Purchased Balance                        |

### 16.6 Capabilities

Capabilities must include:

- Tool access mode.
- Load tools when needed.
- Connector discovery.
- Visuals.
- Artifacts.
- AI-powered artifacts.
- Inline visualizations.
- Code execution.
- File creation.
- Network egress.
- Domain allow list.
- Skills.

### 16.7 Connectors

Connectors must include:

- Directory.
- Search.
- Categories.
- Connected list.
- Details.
- Configure.
- Disconnect/uninstall.
- OAuth/custom auth.
- MCP servers.
- Per-tool permissions.
- Logs.
- Admin/policy controls where applicable.

### 16.8 AGI Code

AGI Code settings must include:

- Appearance/interface/form.
- Transcript text size.
- Session state classification.
- Local sessions allowed.
- Bypass permissions mode.
- Remote control default.
- Draw attention on notifications.
- Worktree location.
- Branch prefix.
- Preview first.
- Persist preview sessions.
- Create pull request automatically.
- Autofix pull request.
- Auto-achieve/archive after PR.
- Authorization tokens.
- Dispatch/co-dispatch.

### 16.9 AGI In Chrome

AGI in Chrome settings must include:

- Extension connected status.
- Native host status.
- Site permissions.
- Allowlist.
- Blocklist.
- Browser history permission.
- Browser action mode.
- File URL access.
- Saved prompts.
- Workflow recording.
- Memory/browser context controls.

### 16.10 Extensions

Extensions settings must include:

- Installed local extensions.
- Filesystem.
- Context7.
- Desktop commander.
- Apify.
- App notes.
- Excel/local app connectors.
- Configure.
- Details.
- Uninstall.

### 16.11 Developer

Developer settings must include:

- MCP config/logs.
- Hooks.
- Skills.
- Plugins.
- Provider diagnostics.
- Feature flags.
- Local runtime logs.
- Sandbox/network allowlist.
- Crash reports.

## 17. Files, Artifacts, And Generated Output

AGI must support generated outputs as first-class product objects.

Examples:

- Markdown documents.
- Code files.
- Images.
- PDFs.
- Spreadsheets.
- Presentations.
- Data files.
- App previews.
- Charts and inline visualizations.

Generated outputs must track:

- Source prompt.
- Source model/provider.
- Compute/session route.
- File type.
- Storage location.
- Checksum.
- Preview renderer.
- Version.
- Retention/deletion behavior.
- Privacy/trust mode.

Artifact UI must include:

- Side panel or equivalent.
- Preview/source switch when applicable.
- Copy.
- Download/export.
- Version history.
- Error-fix loop.
- Share/publish controls where allowed.

### 17.1 Visual Artifact And Design Workspace

The Claude Design reference folder introduces a deeper artifact mode that AGI
must track as a future suite requirement. It is not Mobile v1 scope unless the
founder explicitly narrows it into a small preview/share feature.

AGI's visual artifact/design workspace must support:

- Infinite or large pan/zoom canvas.
- Fixed-size artboards for screens, slides, documents, or generated views.
- Layers/assets/files panel.
- Properties panel for selected object position, size, color, typography, and
  opacity.
- Prototype/preview mode for connected screens or deck-like flows.
- Slide deck and design export where the generated format supports it.
- Multi-artboard versioning/history.
- Regenerate/iterate selected artboard or selected object.
- Trust labels for the model/provider/tool route that created each generated
  design object.
- Storage, share, publish, and delete controls that follow artifact retention
  rules.

This workspace must use AGI-owned interaction and visual design. It may follow
standard canvas/artboard conventions, but must not copy proprietary Claude
screens, icons, wording, or assets.

## 18. Memory Requirements

Memory must be explicit and controllable.

Required memory features:

- View memory.
- Add/edit/delete memory.
- Disable memory.
- Reference chat history toggle.
- Generate memory from history toggle.
- Project memory boundary.
- Temporary chat exclusion.
- Import memory from other AI providers.

Memory import should provide:

- Instructions/prompt for the other AI provider.
- Paste/upload/import screen.
- Parsed candidate memories.
- Dedupe.
- Edit before save.
- Approve all/start import.

Memory must never silently absorb Local-only sensitive data into synced/global
memory.

## 19. Connectors, MCP, Plugins, And Skills

AGI connectors should be MCP-first where possible.

Connector requirements:

- Directory.
- Search.
- Categories.
- Auth setup.
- Permissions.
- Tool list.
- Per-tool approve/deny.
- Logs.
- Disconnect/delete behavior.
- Admin policy where applicable.

Tool access modes:

- Off.
- Ask/load when needed.
- Auto-load safe tools.
- Always available for selected conversation.

Skills requirements:

- User skills.
- Project skills.
- Marketplace/plugin skills.
- Versioning.
- Invocation from slash menu or plus menu.
- Scope and permissions.

Plugins requirements:

- Install.
- Enable/disable.
- Update.
- Uninstall.
- Namespacing.
- Marketplace/source controls.
- Included MCP servers, skills, hooks, subagents, and prompts.

## 20. Scheduled Tasks, Dispatch, And Automations

AGI should support recurring and long-running work across the suite. Free
Cloud chat is open to every signed-in account (D-2026-12-01-01); scheduled
tasks and AGI Work start at Premium (D-2026-12-01-05; catalog `maxScheduledTasks`
and `agi_work`).
Paid plans and paid-only execution remain entitlement-gated, and new paid
acquisition remains waitlist/access-code gated.

Required concepts:

- Local scheduled task.
- Cloud routine (Premium and up; Free and Basic have no scheduled tasks).
- Thread automation.
- Project automation.
- Dispatch from mobile/web to Desktop.
- Run history.
- Pause/resume/delete.
- Notification.
- Permission review.
- Worktree/session isolation when editing files.

Mobile v1 only needs the pieces required for Cloud sign-in and future Dispatch
readiness. Desktop and CLI carry the deeper automation workflows later.

## 21. Privacy, Security, And Safety

### 21.1 Local Privacy

Local mode must be tested for:

- No hidden provider calls.
- No hidden Cloud calls.
- No hidden sync.
- Local files stay local.
- Local chats stay local unless explicitly moved.

### 21.2 BYOK Privacy

BYOK must disclose:

- Provider.
- Model.
- Endpoint class.
- Native/server tool use.
- Retention/training claim or unknown state.
- Cost responsibility.
- Payload preview for high-risk sends.

### 21.3 Cloud Safety

Free Cloud is public (D-2026-12-01-01), so these controls no longer gate Free
access: they must keep pace with Free use, and they gate self-serve paid
acquisition (`definition.md`, Launch Lock; `commercial.md`, Managed Credit
Requirements):

- Usage ledger exists.
- Provider cost snapshots exist.
- Monthly limits exist.
- Abuse and fraud controls exist.
- Refund/chargeback policy exists.
- Retention and deletion controls exist.
- Provider terms are reviewed.
- Support/audit workflows exist.

### 21.4 Browser And Computer Use

Browser/computer use must treat external content as untrusted.

Required controls:

- Site/app permission prompts.
- Allowlists/blocklists.
- High-impact confirmations.
- No sensitive action without user approval.
- Clear visible state while AGI controls browser/app.
- Logs/audit trail.
- Manual takeover path.

## 22. Analytics And Telemetry

AGI needs enough telemetry to improve product quality without violating privacy.

Allowed by default for public Local mode:

- Crash/error metadata that does not include prompt/file content, if user policy
  allows.
- App version.
- Device/platform metadata needed for debugging.
- Feature availability state.

Not allowed without consent:

- Raw prompts.
- Raw files.
- Local file paths.
- Local tool output.
- Browser history.
- Screenshots.
- Generated content from Local chats.

Telemetry settings must be visible under Privacy.

## 23. Release Management

### 23.1 Mobile Release Gate

Mobile release requires:

- Product requirements in this PRD satisfied or explicitly deferred.
- Automated checks passing.
- Manual QA matrix complete.
- App Store metadata complete.
- Privacy policy/support URL live.
- Known flaws documented.
- Trust-boundary tests complete.
- Founder signoff.

### 23.2 Surface Transition Gate

The team may move from Website to Mobile only after:

- Website release-readiness checks pass on the production-intended build.
- Release notes/changelog updated.
- Known Website v1 gaps documented.
- Mobile kickoff scope approved.

The only exception is founder-authorized next-surface work during QA, testing,
review, or other waiting periods.

### 23.3 Completion Evidence

For every PRD requirement marked complete, record:

- Repo path.
- Verification command or manual QA note.
- Date.
- Surface.
- Trust mode.
- Known residual risk.

### 23.4 Free Launch Gate

A surface is part of the Free launch when a Free account can do, on the build
that is publicly obtainable, everything `docs/product/commercial.md` "Free On
Each Surface" scopes for it, and each line below that applies to the surface
has an evidence record for that surface (`audit/ledger/verification-records.jsonl`,
`configuration.plan` `free`). A local-build record proves the code path; only a
record on the released build or in production closes a line (AGENTS.md section
13). The level each line and surface has reached today is in
`knowledge-base/70-qa/start-here/free-launch-readiness.md`.

| Area                        | Acceptance criterion                                                                                                                                                                                                      | Source                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Register and sign in        | A new person signs up, passes the age check, and lands on Free with no code or waitlist; sign-out and sign-in again work. On Chrome, the Store build signs in with its Store identity; on the CLI, `agi login` completes. | D-2026-12-01-01; blocker 35                |
| Core journeys               | A Free turn streams an answer and settles as complete on every Cloud surface; Local or own-key turns do the same on the CLI and VS Code.                                                                                  | `commercial.md` Free On Each Surface       |
| Model selection and routing | Auto answers on the everyday class; the picker offers only Free models and shows every other model locked with the plan that unlocks it; a locked pick sends nothing.                                                     | D-2026-12-01-04                            |
| Conversations and history   | A Free conversation survives reload and appears on every Cloud surface; a Chrome conversation that ran wholly in Managed Cloud can be continued on the web.                                                               | `definition.md` Continuity                 |
| Memory and context          | With memory on, a saved fact is recalled in a new chat; with memory off nothing is saved or read.                                                                                                                         | catalog `memory_personalization`           |
| Projects and files          | Up to five projects; an upload is read by the answer and counted against the daily upload count; the sixth project and the count past the limit are refused with the reason.                                              | E34; D-2026-12-01-05                       |
| Tools and integrations      | Web search runs and counts; images, Deep Research, connectors and AGI Work open Upgrade and are also refused by the server for Free.                                                                                      | D-2026-12-01-05; owner decision 2026-10-22 |
| Usage limits                | The usage screen shows Upgrade only (Mobile: the open question in `commercial.md`); at a limit the notice names the reset time and Upgrade is never the only way on; nothing shows plan usage in credits.                 | D-2026-12-02-06; D-2026-12-01-06, 09       |
| Errors                      | A refusal for a plan reason names the plan that includes it in words; a transient failure keeps the draft and offers retry, not Upgrade.                                                                                  | `definition.md` media offers               |
| Security and privacy        | Free data paths stay inside their trust boundary; uploads get the basic checks and no page claims malware scanning; analytics load only after consent; the CLI ships with the never-run fix.                              | D-2026-12-01-10; E33; E36                  |
| Build and release           | The public artifact came from its release pipeline at a recorded commit, and the site's surface status matches what is obtainable.                                                                                        | D-2026-12-01-11; `audit/blockers/`         |
| Cross-surface consistency   | Free gets the same answer to "can I use this" on every surface, and every surface difference is recorded in `audit/ledger/feature-surface-map.json`.                                                                      | AGENTS.md section 3                        |
| Testing and monitoring      | A Free journey runs in CI or on a schedule; an outside monitor polls `/api/health`; a tripped Free stop reaches a person.                                                                                                 | D-2026-12-02-08; blockers 31, 32           |
| Documentation               | Help explains Free and its limits on each surface in the leaders' plain style; this section, `commercial.md` and the readiness page agree.                                                                                | AGENTS.md section 11                       |
| Known limitations           | Every Free limitation a person can hit is either fixed or stated where people look for it, with a register row behind it.                                                                                                 | `audit/registers/known-flaws.md`           |

## 24. Agent Operating Rules

Future agents must:

- Read `AGENTS.md`.
- Read `docs/product/definition.md`.
- Read this PRD when doing product or UX work.
- Read the parity matrix for feature implementation.
- Read provider strategy for model/BYOK work.
- Check known flaws before claiming a new bug.
- Work only on the active surface unless explicitly authorized.
- Avoid broad unrelated refactors.
- Avoid deleting user/unrelated changes.
- Avoid copying proprietary assets or code.
- Update docs and decisions when product behavior changes.

Agents must not:

- Invent APIs, routes, env vars, schemas, prompts, docs, model IDs, or release
  status.
- Mark features complete from build success alone.
- Start next-surface implementation just because another surface is documented.
- Route Local content to BYOK/Cloud silently.
- Treat BYOK as equivalent to Local privacy.
- Claim paid Managed Cloud is open, or a surface released, before its gates are met.

## 25. Unresolved Requirements

Statements in this document that no decision, document or code owner settles, as
of 2026-12-05. Each stays as written until its owner settles it; product calls
go to `audit/decisions/open-questions.md`, conflicts between documents to
`audit/registers/contradictions.md`.

| Item                                                                                                                                                                                        | Where                | Who settles it                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------ |
| The serial surface order (Decision 20) against six-surface parity and the six-surface Free launch (section 23.4, `commercial.md`).                                                          | sections 1, 2.2      | founder (CX-009 in `audit/registers/contradictions.md`)                              |
| Whether PR-4 (local inference on desktop without a paid plan) gives the public Desktop a Local chat or means AGI Code only; D-2026-09-15-04 keeps Desktop inference in Managed Cloud today. | sections 5.1, 12     | founder (`knowledge-base/10-requirements/open-product-choices.md`, PR-4 and Desktop) |
| Which persona matters most commercially, and any segment size or demographic; the repository holds no user research.                                                                        | section 5            | founder                                                                              |
| Whether developers become the strongest audience has no source beyond this document.                                                                                                        | section 5.2          | founder                                                                              |
| Cloud developer turns on Free in the CLI and VS Code.                                                                                                                                       | sections 5.2, 13, 15 | open question 18                                                                     |
| A Free usage screen on a build that sells nothing (Mobile).                                                                                                                                 | U-USE-003            | open question 14                                                                     |
| The Mobile crash-free QA threshold.                                                                                                                                                         | section 10.14        | unknown owner                                                                        |
| Which legal and policy pages every public page must link to.                                                                                                                                | W-LEGAL-001          | legal-policy owner                                                                   |
| Acceptance criteria for the longer-term Desktop, CLI, Chrome and VS Code scope lists.                                                                                                       | sections 12 to 15    | product, as each area is next changed                                                |

## 26. Glossary

| Term                    | Meaning                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| AGI                     | Public product brand.                                                                                                                 |
| AGI Workforce           | Formal platform and repo name.                                                                                                        |
| Surface                 | One of Mobile, Website, Desktop, CLI, Chrome Extension, VS Code Extension.                                                            |
| Local                   | Local-first mode with no silent provider/cloud routing.                                                                               |
| BYOK                    | Bring Your Own Key, direct user-owned provider route.                                                                                 |
| Cloud                   | AGI-managed compute/provider route. Free is open to every account after sign-in; paid acquisition remains waitlist/access-code gated. |
| Provider route          | Provider plus endpoint class plus model id plus capabilities and privacy/cost metadata.                                               |
| Native tool             | Tool executed by the model provider's infrastructure/API.                                                                             |
| AGI local tool          | Tool executed by AGI on local device/host/runtime.                                                                                    |
| Connector               | Integration that exposes external data/actions, preferably through MCP.                                                               |
| Artifact                | Generated or editable output shown outside the normal message stream.                                                                 |
| Visual design workspace | Canvas/artboard-based artifact workspace for generated designs, prototypes, slide-like flows, and visual documents.                   |
| Memory                  | Saved context AGI may use in future conversations.                                                                                    |
| Dispatch                | Task handoff from one surface, especially Mobile, into Desktop/local or Cloud work.                                                   |
| Persona                 | A set of goals and jobs that one kind of user brings to the product (section 5); not a demographic profile.                           |

## 27. PRD Maintenance Rule

This PRD should grow as decisions become concrete. Do not split it into many
scattered PRDs unless the current docs map is updated and the compact source of
truth still points to a single read path.

When adding or changing requirements:

1. Update this PRD.
2. Update `docs/product/definition.md` if the compact product lock changes.
3. Update `audit/prior-audits/parity-implementation-matrix.md` if feature status or
   parity requirements change.
4. Update `docs/decisions/README.md` if a conflict is resolved or a
   new lock is created.
5. Write each new functional requirement in the four-part form at the top of
   this document; re-read the personas in section 5 when the plan catalog or
   `commercial.md` changes.
6. Run doc/agent checks.
