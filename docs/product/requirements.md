# AGI Product Requirements Document

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

On 2026-12-26 the statements on trust modes (2.4), AGI Code sessions (12), purchased credits (16.5) and
released connectors (16.7) were checked against the code and the decision records and corrected, and
sections 24 and 26 became pointers to their owners. The rest was last read on the date each section
gives, or on 2026-12-19.

This is the long-form product requirements document for AGI and AGI Workforce.
It is the durable product spec for humans and coding agents when the compact
source-of-truth docs are not enough. Use it with:

- `docs/product/definition.md` for the compact product lock.
- `docs/product/commercial.md` for plans, the Free plan and what Free gets on each surface.
- `knowledge-base/20-features/catalog.json` and `audit/ledger/feature-surface-map.json` for what exists
  feature by feature and surface by surface.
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
Surface Roles.

### How the scope lists are marked

Sections 6 to 9 and 16 to 22 state scope, not testable requirements; each is converted to
the four-part form as its area is next changed. Until then every item carries its status
in the code, read on 2026-12-05:

| Status     | Meaning                                                                                                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| met        | The code or guard that implements the item was found at the owner the row names, and it has a production caller: code a public surface runs, or a guard CI runs.                                                                                  |
| partly met | Found for some parts or surfaces only; or the row names public surfaces where the capability ledger rates the feature partial or missing; or the implementing type, field or function exists but nothing outside its own file and tests reads it. |
| not met    | No implementing code with a production caller was found where the row says it looked.                                                                                                                                                             |

This is implementation status read from the code, not evidence that anything was seen
working; that lives only in `audit/ledger/verification-records.jsonl`. Where a row gives a
feature ID (F016-07), its surface split comes from the capability ledger as rolled up in
`knowledge-base/20-features/catalog.json` on 2026-12-05; every other row rests on reading
the code it cites, and every path was confirmed to exist that day. "No setting found"
and "no field" report a search of the named owner, not a proof of absence. Code in
`apps/desktop/src` reaches only the internal Tauri build and does not count for the public
Desktop. Nor does code behind a hand-set release switch that is off: while
`REMOTE_CONTROL_RELEASE_STATE` (E31 in `docs/decisions/2026-12-02-engineering-decisions.md`) and `CONNECTOR_RELEASE_STATE` are
`coming_soon`, and while a Mobile `FEATURES` entry in `apps/mobile/lib/v1FeatureFlags.ts` is
`false`, the entry points that switch guards show Coming soon or return nothing, so such a
row says "built, Coming soon" and is rated only by what runs while the switch is off. `SURFACE_STATUS`
in `apps/web/lib/surface-status.ts` is read here as whether the site offers a download
(DT-REL-001), not as a feature switch. A declared contract is not an implementation: `ChatIntent`, `SyncedAppConversation`,
`SyncedAppMessage` and `SuiteToolEvent` in `packages/contracts/types/src/suite-contracts.ts`
have no production reader; `ArtifactManifest` and `ComputeSession` are built only by the
internal Tauri build's local publish (`buildTrustBoundaryInput` in
`packages/platform/artifacts/src/artifacts.ts`), and `GeneratedFile` is rebuilt at render
from the stored `GeneratedFileWire` (9.4); and production reads `TRUST_MODE_CONTRACTS` only
through `managed.mode` and `evaluateProviderEgress`, always for Managed (7). Sections 7 and 9 were re-read on 2026-12-05
against the records production writes: the Web `web_conversations` and `web_messages` tables
(with `web_messages.metadata`), the CLI session file (`ManagedSession` in
`apps/cli/src/platform/runtime/session.rs`) and the Mobile Local store
(`chat-message-store-local` in `apps/mobile/stores/chat/chatMessageStore.ts`).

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
- The person's own provider key: "Your key" in the interface, BYOK (Bring Your Own Key) in code.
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

AGI has three user-visible trust modes. The label for a person's own provider key is "Your key" on
every surface; "BYOK" stays in code, on the `/byok` page and in legal text (D-2026-12-24-09):

| User label | Internal meaning                                           | User promise                                                                                                                                                                                                                                                                                                                                             |
| ---------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local      | Local runtime, local storage, local tools where available. | AGI does not silently send chats, files, tools, or developer sessions to BYOK or managed cloud.                                                                                                                                                                                                                                                          |
| Your key   | User-owned provider key and direct provider route.         | AGI uses the selected provider/model with visible provider labels and disclosure.                                                                                                                                                                                                                                                                        |
| Cloud      | AGI-managed compute and provider access.                   | Free is open to every signed-in account with no end date (D-2026-12-01-01, which replaced the public alpha of 2026-06-27); paid acquisition remains waitlist/access-code gated. Metering, abuse, retention, deletion, and provider-term controls keep pace with Free usage. `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident-response kill-switch only. |

**Planned: "Your plan".** A fourth place a model can run is decided for AGI Code on Desktop
(D-2026-12-24-03): the maker's own agent runs on the person's computer, on a plan the person already
pays that maker for, and no such request passes through AGI's servers. Nothing in this repository
implements it on 2026-12-26, so no requirement below may be read as covering it. Its requirements are
written when the terms in `docs/research/subscription-agents-in-agi-code-2026-12-24.md` are settled.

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
| Outside the plan | Image generation, Deep Research, multi-step tasks, scheduled tasks and video (`commercial.md`, "Not on Free on any surface"; connectors are on Free since D-2026-12-07-04); each opens Upgrade, which names the plan in words (D-2026-12-03-01).                                                                                                                                                                                                                                                                                                            |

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

| Field           | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who             | Power users and teams (section 5.3 before 2026-12-05); J2 audience "professionals and teams", J5 audience "creators", J6 audience "business leads".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Goals           | Individual: stronger models, media, research and longer-running work in one place. Admin: give a team the product with shared controls and govern data, retention and spend.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Context         | Uses the product daily for work and produces documents, decks, sheets and images. The admin compares vendors on data handling and administration (`docs/product/enterprise-readiness.md`) and may need invoices rather than cards (`commercial.md`, Payment Guidance).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Jobs to be done | Build office files that open (J2); generate and iterate images (J5; `image_generation`, paid plans); run Deep Research (`deep_research`, paid plans); delegate multi-step tasks and scheduled tasks (`agi_work`, Premium and up; D-2026-12-01-05); use connectors once released (`connectors`, every plan since D-2026-12-07-04; `CONNECTOR_RELEASE_STATE`); generate video (`video_generation`, Ultra and Enterprise). Admin: assign Standard and Premium seats, where only the workspace owner changes the bill (`definition.md`, Team seats); use team administration (`team_admin`); on Enterprise, audit logs and organization and provider policy (`enterprise_controls`; `commercial.md`, Enterprise Path), and single sign-on, which is Coming soon (D-2026-12-01-12). |
| Surfaces        | Web first (administration and billing are there), then Chrome, Desktop and Mobile; the CLI and VS Code where P2's jobs apply. Trust mode: Managed Cloud.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Plan            | Premium, Max or Ultra; Team, a Team Premium seat, or Enterprise (`BILLING_PLAN_PRICING`; prices live only in that catalog). None can be newly bought before 2027-01-01 (R-07).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Must never see  | Plan usage in credits (D-2026-12-01-09); purchased credits spent while usage credits are off (`commercial.md`, Allowance And Purchased Balance); a member's data reach a provider the organization's policy excludes (`commercial.md`, Enterprise Path).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## 6. Global Information Architecture

Sections 6 to 9 and 16 to 22 are scope lists, not yet testable requirements. Each item
carries its status in the code as read on 2026-12-05 (see "How the scope lists are marked"
at the top). The scope is the shared owner and the public surfaces; a row names the
surfaces that lack the item.

### 6.1 Universal Composer

Every chat-like surface should converge on one composer pattern. Surface adaptations are
allowed; the underlying concepts should remain stable.

| Item                                              | In the code | Where                                                                                                                         |
| ------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Input box                                         | met         | `ChatInput` in `packages/ui/unified-chat/src/components/ChatInput.tsx`; every surface (F007-05)                               |
| Plus/add control                                  | partly met  | `AttachmentMenu` in `ChatInput.tsx`; `ComposerPlusMenu.tsx` on Web; partial on VS Code and Chrome (F013-12)                   |
| File/attachment control                           | met         | `apps/web/features/chat/hooks/use-attachments.ts`; every surface (F014-01)                                                    |
| Model selector                                    | met         | `ModelSelector.tsx` in unified-chat; `apps/web/features/chat/components/Composer/ComposerFooter.tsx`; every surface (F015-05) |
| Mic control                                       | partly met  | Mic button in `ChatInput.tsx`; dictation is partial on Web, Desktop, Mobile, VS Code and Chrome (F049-01)                     |
| Send/stop control                                 | met         | `SendButton.tsx` in unified-chat; every surface (F013-02)                                                                     |
| Visible mode/provider label where routing matters | partly met  | `ProvenanceFooter.tsx` in unified-chat names model and provider under an answer; partial on VS Code (F079-08)                 |

### 6.2 Universal Chat Concepts

Every chat surface should support or explicitly gate:

| Item                             | In the code | Where                                                                                                                               |
| -------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| New chat                         | met         | every surface (F004-01)                                                                                                             |
| Recent chats                     | partly met  | `packages/ui/ui/src/sidebar/Sidebar.tsx`; partial on CLI, VS Code and Chrome (F005-04)                                              |
| Temporary/private chat           | partly met  | `apps/web/lib/temporary-chat-policy.ts`; missing on VS Code (F012-08)                                                               |
| Conversation title               | met         | `apps/web/app/api/chat/conversations/[id]/messages/lib/generate-title.ts`; every surface                                            |
| Message streaming                | met         | `apps/web/lib/hooks/useChatStream.ts`; every surface (F019-05)                                                                      |
| Stop/cancel                      | met         | every surface (F013-02)                                                                                                             |
| Retry/regenerate                 | partly met  | `onRetry` in `packages/ui/unified-chat/src/components/ActionBar.tsx`; partial on CLI, VS Code and Chrome (F017-06)                  |
| Edit/resend                      | partly met  | `onEdit` in unified-chat `MessageBubble.tsx`; missing on CLI, VS Code and Chrome (F016-05)                                          |
| Branch/fork                      | partly met  | `apps/web/lib/services/conversation-branch-service.ts`; missing on Chrome (F016-07)                                                 |
| Copy                             | partly met  | missing on CLI and VS Code (F016-04)                                                                                                |
| Feedback                         | partly met  | `apps/web/app/api/feedback/route.ts`; missing on CLI and Chrome, partial on VS Code (F017-08)                                       |
| Share/export where allowed       | partly met  | `apps/web/features/chat/components/share/ShareConversationDialog.tsx`; missing on VS Code, partial on CLI and Chrome (F010-04)      |
| Attach files/images              | met         | every surface (F014-01)                                                                                                             |
| Reference project files/sources  | partly met  | `apps/web/features/projects/components/ProjectSourcesPanel.tsx`; missing on VS Code and Chrome, partial on Mobile and CLI (F004-04) |
| Show model/provider/mode labels  | partly met  | `ProvenanceFooter.tsx`; partial on VS Code (F079-08)                                                                                |
| Show tool calls and results      | met         | `ToolCallCard.tsx` in unified-chat; every surface (F057-12)                                                                         |
| Show generated artifacts         | partly met  | `ArtifactPanel.tsx` in unified-chat; missing on CLI, partial on VS Code and Chrome (F007-02)                                        |
| Show errors and recovery actions | met         | `apps/web/features/chat/lib/turn-error-notice.ts`; every surface (F019-06)                                                          |

### 6.3 Universal Sidebar Concepts

Surfaces with a sidebar should include:

| Item                                                                         | In the code | Where                                                                                                                               |
| ---------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Search                                                                       | met         | `packages/ui/ui/src/sidebar/searchShortcut.ts`; every surface (F005-03)                                                             |
| Collapse/expand                                                              | partly met  | `onToggleCollapse` in `Sidebar.tsx`; partial on Web, Desktop, Mobile and Chrome (F007-04)                                           |
| New chat                                                                     | met         | every surface (F005-03)                                                                                                             |
| Projects                                                                     | partly met  | `projects` in `Sidebar.tsx`; partial on CLI, VS Code and Chrome (F005-04)                                                           |
| Artifacts                                                                    | met         | Web and Desktop reach artifacts through the Library entry, `apps/web/shared/components/layout/app-nav-items.ts`                     |
| Recent chats                                                                 | partly met  | as Recent chats in 6.2 (F005-04)                                                                                                    |
| Feature links relevant to the surface                                        | met         | `app-nav-items.ts` on Web and Desktop                                                                                               |
| Account area with initials, name, workspace/account, and feedback affordance | partly met  | `apps/web/shared/components/layout/AccountMenuItems.tsx` (workspace, Send feedback); partial on every surface but the CLI (F005-10) |

### 6.4 Universal Account Menu

The account menu must include:

| Item       | In the code | Where                                                                                                                                                         |
| ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings   | partly met  | `AccountMenuItems.tsx` on Web and Desktop; Mobile uses a Profile page; partial on VS Code and Chrome (F005-10)                                                |
| Language   | not met     | not in the account menu; the display language is chosen in Settings, General (`LanguageSelector` in `apps/web/features/settings/sections/GeneralSection.tsx`) |
| Get help   | met         | `AccountMenuItems.tsx`; Mobile About page                                                                                                                     |
| Learn more | met         | `AccountMenuItems.tsx` (data use, data rights, terms and policies)                                                                                            |
| Logout     | met         | `AccountMenuItems.tsx`; Mobile Profile page                                                                                                                   |

### 6.5 Universal Settings Sections

The target top-level settings IA is below. Not every surface needs every panel in v1, but
the vocabulary and eventual IA are locked. The shared vocabulary is `SETTINGS_NAV` in
`packages/ui/ui/src/settings-nav.ts`; the sections the Web modal renders are
`WEB_SETTINGS_CONTENT_SECTIONS` and `WEB_SETTINGS_BUILT_IN_SECTIONS` in
`apps/web/features/settings/lib/web-settings-sections.ts`, which the public Desktop window
shows as well (`AGENTS.md` section 5).

| Item                                    | In the code | Where                                                                                                                                     |
| --------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| General                                 | met         | Web settings modal                                                                                                                        |
| Account                                 | met         | Web settings modal                                                                                                                        |
| Privacy                                 | met         | Web settings modal                                                                                                                        |
| Billing                                 | met         | Web settings modal                                                                                                                        |
| Usage                                   | met         | Web settings modal                                                                                                                        |
| Capabilities                            | met         | Web settings modal                                                                                                                        |
| Connectors                              | met         | built-in section of the shared modal                                                                                                      |
| AGI Code                                | partly met  | the `agi-code` panel renders only in the internal Tauri build (`apps/desktop/src/features/settings/`); public settings for it are in 16.8 |
| AGI Extension (section `agi-in-chrome`) | partly met  | as AGI Code; the Chrome extension keeps its own settings page (`apps/extension/src/features/options/`)                                    |
| Extensions                              | partly met  | as AGI Code; the public Desktop shows local MCP servers instead (16.10)                                                                   |
| Developer                               | partly met  | as AGI Code; the CLI covers most of 16.11 with commands                                                                                   |

The section once called "AGI in Chrome" is named from `PRODUCT_NAMES.extension` (AGI
Extension, D-2026-12-02-15); its key stays `agi-in-chrome`.

## 7. Trust Modes And Data Flow

What each mode promises is declared as one object, `TRUST_MODE_CONTRACTS` in
`packages/contracts/types/src/trust-mode-contract.ts`. Production reads only part of it:
`evaluateProviderEgress` (`apps/web/lib/server/trust-boundary-crossing.ts`) reads `failover`
and `keyAttribution`, and its two production callers (`apps/web/lib/server/free-quota-turn.ts`
and `apps/web/app/api/artifacts/runtime/artifact-completion.ts`, through
`buildProviderEgressGateResponse`) always pass `mode: 'managed'`, `platform-key` and no
fallback, so in production it enforces the secret scan and never reaches a Local or BYOK
branch; `apps/web/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants.ts`
reads `managed.mode` as a constant. `storage`,
`cloudEgressAllowed` and `syncsAcrossDevices` have no reader, and `refuseTrustTransition`,
which refuses a loosening transition until a person approves it, is called only from tests.
The rows below cite the code each surface runs instead. `check:rust-egress-boundary` scans
only `apps/desktop/src-tauri`, the internal Tauri build, so it is not evidence for a public
surface.

### 7.1 Local Mode

Local mode means:

| Item                                                                                                   | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No AGI account required                                                                                | partly met  | Mobile goes from the on-device age gate to onboarding to the app with no sign-in (`apps/mobile/app/index.tsx`), and Local is its default mode (`appMode: 'local'` in `apps/mobile/src/features/chat/store/appModeStore.ts`); the CLI and the Web's Local turns in the public Desktop window (`apps/web/features/chat/lib/local-turn.ts`, through the Desktop host) were not re-read for this item; Chrome has no Local by design                                                                                                                                                                                                                                                                                                                  |
| Local storage by default                                                                               | partly met  | Mobile keeps Local, non-temporary chats only in the on-device `chat-message-store-local` store (`partialize` in `apps/mobile/stores/chat/chatMessageStore.ts`); CLI sessions are files under `~/.agiworkforce/managed_sessions/` (`apps/cli/src/sessions.rs`); on the Web a Local turn returns before any save (`runLocalTurn` and its branch in `useChatStream.ts`), but a new Local chat still creates a temporary row in `web_conversations` with the placeholder title and no messages (`createConversation` in `apps/web/lib/hooks/useConversations.ts`, called with `isTemporary: true` from `WebChatPage.tsx`, whose `titleStaysOnDevice` keeps the real title off the server); `storage: 'device'` in the contract has no reader          |
| Local model/runtime where available                                                                    | met         | `apps/cli/src/local_models.rs` (Ollama, LM Studio); `packages/platform/local-llm` on Mobile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Local files remain local                                                                               | partly met  | the Web refuses attachments on a Local turn (`LOCAL_ATTACHMENTS_UNSUPPORTED` in `useChatStream.ts`); Mobile refuses requests to the managed cloud while Cloud is not open (`guardedFetch` in `apps/mobile/lib/egressGuard.ts`); the `local-file-uploaded` violation in `suite-contracts.ts` is raised by nothing; the path of a Local attachment was not traced on Mobile or the CLI                                                                                                                                                                                                                                                                                                                                                              |
| Local tools run on local device or local host                                                          | partly met  | not traced on the CLI or Mobile; `check:rust-egress-boundary` covers only the internal Tauri build, and `cloudEgressAllowed: false` has no reader                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| No hidden provider/API/cloud call                                                                      | partly met  | `guardedFetch` on Mobile; on the CLI, `CloudClient::admit` refuses every cloud request outside Managed (`apps/cli/src/cloud/client.rs`); `check:trust-boundaries` in CI (`.github/workflows/ci.yml`); on the Web a new Local chat calls `/api/chat/conversations` to create its temporary row (Local storage above)                                                                                                                                                                                                                                                                                                                                                                                                                               |
| No sync unless the user explicitly signs in and moves selected content into a synced app-chat boundary | met         | the CLI syncs only Managed sessions (`sync_to_account` in `apps/cli/src/agent/mod.rs`, refused below Managed by `CloudClient::admit`) and moves a Local session only by a reviewed fork (7.4); Mobile's sync engine reads only the cloud store (`apps/mobile/services/cloudSyncEngine.ts`), and Local chats live in the device store; the Web returns from a Local turn before any save, refuses a Cloud model in a chat that holds Local turns (`LOCAL_TURN_IN_CLOUD_CHAT`), and the row a new Local chat creates is temporary and holds no messages, which the conversation list and the sync pull leave out (`apps/web/app/api/chat/conversations/route.ts`, `apps/web/app/api/chat/sync/route.ts`); `syncsAcrossDevices: false` has no reader |

Local mode must fail closed. If a requested capability requires remote compute, the app
must show the requirement and offer a fork/continuation, not silently route. Partly met:
the CLI offers a reviewed fork to BYOK or Managed (7.4); the Web shows the BYOK fork dialog
when a Local conversation turns to a BYOK model and then refuses to send (7.4); and Mobile refuses a Cloud model in Local mode
(`apps/mobile/stores/chat/chatExecutionStore.ts`); the contract's `failover: 'refuse'` and
`downgrade-needs-approval` are not reached in production (7).

### 7.2 BYOK Mode

BYOK mode means:

| Item                                                                                         | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The user supplies the provider key or endpoint credentials                                   | met         | `API_KEY_PROVIDERS` in `apps/cli/src/auth.rs`, kept in the OS keychain (`apps/cli/src/secure_store.rs`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Prompts/files/tool payloads may go to the selected provider                                  | partly met  | the CLI, and VS Code and Desktop AGI Code through the CLI app-server each of them starts (`apps/extension-vscode/src/integrations/localRuntimeClient.ts`, `apps/desktop/electron/runtime/developerSessionService.ts`): a turn goes to the provider of the user's own key (`API_KEY_PROVIDERS` in `apps/cli/src/auth.rs`); hosted AGI Code on the Web takes the person's own key for a coding agent ("Your API key for this agent", `needsUserCredential` in `apps/web/features/code/components/CodeComposer.tsx`; `cloud-code-session-open.ts` passes it into the sandbox through `resolveHarnessEnvs` in `apps/web/lib/e2b/runtime.ts`); Web chat refuses BYOK (7.4); `storage: 'user-provider'` in the contract has no reader                                                                                                     |
| AGI does not pay for the inference                                                           | partly met  | the CLI calls the provider with the user's key from the OS keychain (`apps/cli/src/secure_store.rs`), and VS Code and Desktop AGI Code turns run in that CLI's app-server; a hosted AGI Code agent on the Web given the person's key calls that provider with it, while its sandbox runs on AGI; `keyAttribution: 'user-key'` is read by `evaluateProviderEgress`, but no production caller passes BYOK (7)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| AGI must label provider, model, endpoint class, and tool route                               | partly met  | provider and model in the CLI status bar (`provider_label` in `apps/cli/src/design_system.rs`, drawn in `tui/tui_app.rs`); in VS Code the header pill shows "Your key" with the provider (`SESSION_IDENTITY_BY_SOURCE` in `apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts`) and the model pill the model; Desktop AGI Code's session line shows the model and "Your key" but not the provider (`localSessionContext` in `apps/web/features/code/local-code.ts`); on the Web `ProvenanceFooter.tsx` and `LocalByokHandoffDialog.tsx`; endpoint classes exist in the registry (`REGISTRY_ENDPOINT_HOST_RULES`) but no label shows them; no tool-route label found; a hosted AGI Code session on the Web run with the person's key shows the chosen agent, and no provider, model or cost label was found for it |
| Provider retention/training terms must be disclosed from verified metadata or marked unknown | partly met  | the catalog holds them (`training` and `dataRetention` per route in `packages/ai/model-registry/catalog/model-routes.json`; `getProviderTrainingPolicy` defaults to `unknown`); shown to workspace admins (`WorkspacePolicySection.tsx`), not to a BYOK user at send time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

BYOK cannot be treated as "private like Local." It is user-controlled provider routing,
not local execution.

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

In the code: the paid waitlist and access-code gate is
`apps/web/lib/server/billing-waitlist-access.ts`; the kill switch is read in
`apps/web/lib/managed-compute-gate.ts`; metering is the managed usage ledger
(`apps/web/db/neon/0182_managed_usage_microusd_ledger.sql`) and the plan windows in
`packages/contracts/types/src/managed-usage-limits.ts`. All met.

Public UI presents Managed Free as the Free plan, available after sign-in.
Upgrade entry presents the paid waitlist/access-code gate. Capacity-specific
access requests remain separate. The UI must not over-claim general
availability or SLA guarantees it cannot yet honor.

### 7.4 Trust Boundary Crossing

Crossing from Local to BYOK or Cloud requires the steps below. The shared owner is
`buildLocalToByokHandoffDraft` in `packages/platform/utils/src/privacyHandoff.ts`, the
`HandoffDraft` type in `suite-contracts.ts` and `LocalByokHandoffDialog` in
`packages/ui/unified-chat/src/components/LocalByokHandoffDialog.tsx`. On a public surface
only the Web mounts the dialog (`WebChatPage.tsx`, when a Local conversation turns to a
BYOK model), and its confirm step refuses: "Direct BYOK is not available on web. Nothing
was sent." (`handleConfirmHandoff`). The CLI completes the crossing with its own owner, not
the shared one: `/continue-with-byok` and `/continue-with-cloud` put an editable draft with
the selected, secret-redacted transcript in the input (`continue_with_handoff_draft` in
`apps/cli/src/claude_parity.rs`), and sending it unchanged forks the saved Local session
(`complete_pending_privacy_handoff` in `apps/cli/src/agent/mod.rs`). The Desktop dialogs
that complete a crossing (`ByokConversationDialog.tsx`, `CloudFolderAttachSheet.tsx`) are in
`apps/desktop/src`, the internal Tauri build. `apps/cli/src/context_handoff.rs` reads the
Chrome extension's selection link and is not a trust crossing.

| Step                                                      | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. User action to continue/fork                           | partly met  | the CLI's `/continue-with-byok` and `/continue-with-cloud` (`apps/cli/src/claude_parity.rs`); the Web dialog's confirm button refuses instead of continuing                                                                                                                                                                                                                                                                                    |
| 2. Context selection                                      | met         | `candidates` and `selectedContextIds` in the Web dialog; on the CLI the command's argument sets how many recent messages go (`parse_handoff_limit`, default 8, in `apps/cli/src/claude_parity.rs`), and the draft counts what it left out                                                                                                                                                                                                      |
| 3. Secret scan/redaction warning                          | partly met  | the Web dialog lists `redactionReport` findings and a `blocked` report disables confirm, but that dialog refuses at confirm; the CLI, the only public surface that completes a crossing, redacts the draft (`redact_secrets` in `apps/cli/src/secret_redaction.rs`) and shows redactions only as inline `[REDACTED_…]` placeholders, with no warning or count in the draft (`continue_with_handoff_draft`) or in its notice (`tui/tui_app.rs`) |
| 4. Payload preview                                        | met         | `redactedPayload` shown before confirm on the Web; the CLI puts the redacted draft in the input to review and edit before it is sent (`continue_with_handoff_draft`)                                                                                                                                                                                                                                                                           |
| 5. Provider/model/route label                             | partly met  | the CLI draft names the destination provider, trust mode and current model (`continue_with_handoff_draft`); the Web dialog labels the target provider and mode (`targetProviderLabel`, `formatProviderModeLabel`) but not the model                                                                                                                                                                                                            |
| 6. Retention/cost disclosure                              | partly met  | on the CLI neither the draft nor its notice states cost or retention before the send; the CLI says "billed by your provider" only on its start view and cost lines (21.2) and states its own history retention in `/privacy-settings` (`render_privacy_settings` in `apps/cli/src/claude_parity.rs`); the Web dialog states the cost implication (`formatPrivacyModeUsageImplication`) and no retention                                        |
| 7. Consent                                                | partly met  | on the CLI consent is sending the reviewed draft unchanged: `complete_pending_privacy_handoff` (`apps/cli/src/agent/mod.rs`, run first in `send_inner` in `agent/chat.rs`) forks only then, and drops the armed handoff when the text differs; on the Web `consentRequired` is set on every draft, nothing sets `consentedAt`, and the confirm refuses                                                                                         |
| 8. New branch/continuation, preserving the Local original | partly met  | the CLI forks the saved Local session (`fork_redacted_continuation` in `apps/cli/src/platform/runtime/session_control.rs`), records the destination in the fork's `routing_authority` and leaves the source file unchanged; the Web refuses and leaves the Local conversation unchanged; the Desktop fork and Managed attach exist only in the internal Tauri build                                                                            |

## 8. Provider And Model Requirements

### 8.1 Provider Route Object

AGI must treat a route as:

```text
provider + endpoint class + model id + capability metadata + pricing metadata + privacy/retention claim + runtime health
```

Model name alone is not enough. Met: each route in
`packages/ai/model-registry/catalog/model-routes.json` names its provider, harness
(endpoint class, `harnesses.json`), upstream model id, pricing, `dataRetention` and
`training`; capabilities come from the generated catalog
(`packages/contracts/types/src/models.json`) and runtime health from
`packages/ai/routing/src/route-health-store.ts`.

### 8.2 Capability Metadata

Each route needs metadata for the items below. Model-level fields are in
`models.curation.json` (generated into `models.json`); route-level features are in the
`features` of each harness in `harnesses.json`.

| Item                                 | In the code | Where                                                                                                                                |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Text input/output                    | met         | `inputModalities`, `outputModalities`                                                                                                |
| Image input                          | met         | `inputModalities` `image`, `imageInput.detailValues`                                                                                 |
| Audio input/output                   | met         | `inputModalities` and `outputModalities` `audio`                                                                                     |
| File input                           | partly met  | PDF only: `inputModalities` `pdf` and `documentInput`; other file types are not modelled                                             |
| Video input/output where relevant    | met         | `inputModalities` `video`, `videoGeneration`                                                                                         |
| Function/tool calling                | met         | `capabilities.tools`                                                                                                                 |
| Parallel tool calls                  | partly met  | harness feature `parallelToolCalls`, declared on 5 of 38 harnesses                                                                   |
| Tool search/deferred tool loading    | partly met  | harness feature `toolDiscovery`, declared on one harness                                                                             |
| JSON/structured output               | met         | `capabilities.json`; harness `responseFormats`                                                                                       |
| Reasoning/thinking/effort controls   | met         | `reasoning` (`control`, `supportedEfforts`, `defaultEffort`)                                                                         |
| Prompt caching                       | met         | `capabilities.caching`, `cachePolicy`; route `cacheClass`; `promptCacheMinimumTokens` is recorded in the catalog but read by nothing |
| Context length                       | met         | `contextWindow`, `maxInputTokens`                                                                                                    |
| Max output                           | met         | `maxOutputTokens`                                                                                                                    |
| Code execution                       | met         | `capabilities.codeExecution`; harness `codeExecution`                                                                                |
| Computer use                         | met         | `capabilities.computerUse`                                                                                                           |
| Web search/fetch                     | met         | `capabilities.search`; harness `webSearch`; `providerCompatibility.nativeWebFetch`                                                   |
| File search/RAG                      | partly met  | harness feature `fileSearch`, declared on one harness                                                                                |
| Remote MCP                           | partly met  | harness feature `mcp`, declared on one harness                                                                                       |
| Local shell support                  | partly met  | harness feature `hostedShell`, declared on one harness                                                                               |
| Streaming format                     | met         | `capabilities.streaming`; each provider's `sseDelimiter` is recorded in the catalog but read by nothing                              |
| Background mode                      | not met     | no field                                                                                                                             |
| Stateful server conversation support | not met     | no field; the OpenAI adapter can send `previous_response_id` (`translate-responses.ts`) but no route declares it                     |
| Retention/storage defaults           | met         | route `dataRetention`; governance `zeroDataRetention`; `zeroRetentionPromptCache`                                                    |
| Cost/pricing units                   | met         | route `pricing`; model input and output rates                                                                                        |
| Rate limits and health               | met         | `rateLimits` in `routing-policies.json`, enforced by `packages/ai/routing/src/rate-limits.ts`; `route-health-store.ts`               |

### 8.3 Provider Groups

The long-term provider setup should group routes as below. Providers are listed in the
generated catalog (`providers` in `models.json`), adapters in `packages/ai/providers/`,
and own-key providers in `API_KEY_PROVIDERS` (`apps/cli/src/auth.rs`).

| Group                                                                                                                                                                                     | In the code | Where                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Direct provider keys: OpenAI, Anthropic, Google, xAI, Mistral, DeepSeek, Qwen/Alibaba Model Studio, Kimi/Moonshot, Z.ai/GLM, Bedrock                                                   | partly met  | adapter and own-key entry for OpenAI, Anthropic, Google, xAI, DeepSeek, Qwen, Moonshot and Z.ai (`zhipu`); Bedrock has a catalog provider record only; Mistral has only a harness record (`mistral/chat-completions` in `harnesses.json`) naming an adapter package that does not exist, and no provider record or route |
| 2. Hosted open-model APIs: OpenRouter, NVIDIA NIM, Groq, Hugging Face Inference Providers, Replicate                                                                                      | partly met  | OpenRouter and NVIDIA NIM have an adapter and an own-key entry; Groq has an adapter only; Hugging Face and Replicate have neither                                                                                                                                                                                        |
| 3. Local runtimes: Ollama, LM Studio, llama.cpp, vLLM, Text Generation Inference, MLX/Apple Silicon routes                                                                                | partly met  | Ollama and LM Studio in `apps/cli/src/local_models.rs` and their adapters; llama.cpp and vLLM have catalog provider records and code only in the internal Tauri build; Text Generation Inference and MLX have none                                                                                                       |
| 4. AGI Managed Cloud: Free is open to every signed-in account (D-2026-12-01-01); paid acquisition is waitlist/access-code gated. `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is a kill-switch only | met         | `managed_cloud` provider; 7.3                                                                                                                                                                                                                                                                                            |

### 8.4 OpenAI-Specific Requirements

For OpenAI direct BYOK (owner: `packages/ai/providers/openai/src/`):

| Item                                                                                                                       | In the code | Where                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prefer the current Responses API for new OpenAI-native capability when route metadata supports it                          | met         | `index.ts`: Responses API by default for catalog-known streamable chat models on the native route                                                                                                         |
| Preserve Chat Completions fallback for OpenAI-compatible providers and older flows                                         | met         | `index.ts`, `compat-adapter.ts`                                                                                                                                                                           |
| Use `store: false` for Local/BYOK privacy-preserving calls where supported and appropriate                                 | met         | server-side `store` stays off unless `responsesStore` is set (`index.ts`)                                                                                                                                 |
| Treat background mode as non-ZDR because it requires stored response data                                                  | not met     | background mode is not implemented, so nothing labels it                                                                                                                                                  |
| Track `previous_response_id`/conversation state consistently; do not mix state strategies in one conversation              | partly met  | `translate-responses.ts` sends `previous_response_id` when given and otherwise replays; no check against mixing found                                                                                     |
| Persist tool call/output turns, not only final text                                                                        | partly met  | the Web keeps tool calls in `web_messages.metadata` (read back in `apps/web/lib/connectors/google-user-data.ts`); a trimmed tool result is kept for 24 hours only (`tool-result-store.ts` in the gateway) |
| Use strict schemas for safety-critical tools                                                                               | met         | `resolveOpenAIToolStrictness` in `translate-responses.ts`                                                                                                                                                 |
| Treat OpenAI built-in tools, local AGI tools, and remote MCP tools as separate execution classes with separate disclosures | partly met  | harness features record who provides each tool (`providerSupport`); no per-class disclosure found                                                                                                         |

### 8.5 Anthropic-Specific Requirements

For Anthropic direct BYOK (owner: `packages/ai/providers/anthropic/src/`):

| Item                                                                                                                                                               | In the code | Where                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Use Messages API semantics for custom agent loops                                                                                                                  | met         | `translate.ts`, `stream.ts`                                                                                                                                                                |
| Distinguish client tools from server tools                                                                                                                         | met         | `stream.ts` keeps `tool_use` and `server_tool_use` apart                                                                                                                                   |
| Client tools return `tool_use` and require AGI to execute and return `tool_result`                                                                                 | met         | `translate.ts`                                                                                                                                                                             |
| Server tools return `server_tool_use` and execute on Anthropic infrastructure                                                                                      | met         | `stream.ts`                                                                                                                                                                                |
| Handle `pause_turn` continuation for long-running server tools                                                                                                     | partly met  | mapped to the `pause_turn` stop reason (`stream.ts`, `provider-adapter.ts`) and offered as Continue (`packages/ui/unified-chat/src/lib/continue-generation.ts`); no automatic continuation |
| Preserve thinking blocks where required for tool-use continuity                                                                                                    | met         | `replay-policy.ts`; `redacted_thinking` replay in `stream.ts`                                                                                                                              |
| Use model/capability metadata from official Models API/docs, not guessed model IDs                                                                                 | met         | sourced entries in `models.curation.json`; `check:model-id-literals`                                                                                                                       |
| Treat code execution, Files API, Managed Agents, MCP connectors, and agent skills as non-ZDR or special-retention features unless official metadata says otherwise | partly met  | zero-data-retention is recorded per transport (`zeroDataRetention` in `provider-governance.json`), not per feature                                                                         |

### 8.6 Tool Search

Tool search/deferred tool loading is a core AGI requirement. Large tool catalogs
must not be dumped into every prompt. AGI should implement provider-neutral tool
discovery:

| Item                                                                  | In the code | Where                                                                                                                                                        |
| --------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Start with a small default tool set                                   | met         | `selectToolSchemas` and its byte budget in `apps/web/app/api/llm/v1/chat/completions/lib/tool-schema-loader.ts`; core tools in `apps/cli/src/tool_search.rs` |
| Search/load tools when relevant                                       | met         | the same two owners; what is left out is listed on the tool directory tool                                                                                   |
| Expose provider-native tool search where supported                    | partly met  | harness feature `toolDiscovery`, declared on one harness                                                                                                     |
| Preserve tool source, permission, schema version, and retention label | partly met  | qualified names carry the source and permissions are kept; no schema version or retention label found                                                        |
| Support local fallback for providers without native tool search       | met         | both owners above are provider-neutral                                                                                                                       |

## 9. Shared Agent Harness Requirements

The same conceptual harness must power every surface, even if implementation
details differ. The shared contract types are in `packages/contracts/types/src/suite-contracts.ts`;
of the session ones, `ChatIntent`, `SyncedAppConversation`, `SyncedAppMessage` and
`SuiteToolEvent` have no production reader, so 9.1 to 9.3 are read against what each
surface persists: on the Web, `web_conversations` and `web_messages` (tool activity in
`web_messages.metadata`, as `tools`, written by `apps/web/lib/hooks/useChatStream.ts`, and
`agentActivity`, rebuilt and stored by
`apps/web/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ts`); on the CLI,
the session file (`ManagedSession` in `apps/cli/src/platform/runtime/session.rs`); on
Mobile, the Local store (`ConversationSummary` and `ChatMessage` in
`apps/mobile/types/chat.ts`, kept by `apps/mobile/stores/chat/chatMessageStore.ts`).

### 9.1 Sessions

A session must include:

| Item                               | In the code | Where                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session id                         | met         | `web_conversations.id`; `ManagedSession.session_id`; `ConversationSummary.id` on Mobile                                                                                                                                                                                    |
| Surface                            | partly met  | the CLI session's `created_by` and `client`; Mobile records only its own chats; the Web's `origin_surface` is set by the trigger in `apps/web/db/neon/0240_resource_provenance_columns.sql` from the `request.surface` setting, which no code sets, so Web rows carry none |
| User/account state when applicable | met         | `user_id` and `organization_id` on `web_conversations`; a Mobile Local chat has no account by design                                                                                                                                                                       |
| Trust mode                         | partly met  | `routing_authority.privacy_mode` on the CLI session; `executionMode` (`local` or `cloud`) on each Mobile conversation; the Web has no mode column and stamps `metadata.privacyMode` only on Local turns (`apps/web/features/chat/lib/local-turn.ts`)                       |
| Provider route                     | met         | `web_messages.provider` and `web_conversations.selected_route_id`; `routing_authority.provider` on the CLI session; `provider` on Mobile conversations and messages                                                                                                        |
| Model route                        | met         | `model` on `web_conversations` and `web_messages`; `ManagedSession.model`; `model` on Mobile conversations and messages                                                                                                                                                    |
| Project/workspace context          | met         | `web_conversations.project_id`; `ManagedSession.workspace_root`; `projectId` on Mobile                                                                                                                                                                                     |
| Messages and tool events           | met         | `web_messages` with `tools` and `agentActivity` in its metadata; `ManagedSession.messages`; Mobile messages with `toolCalls`                                                                                                                                               |
| Attachments and generated files    | met         | `attachments` and `generatedFiles` in `web_messages.metadata` (`useChatStream.ts`); `attachments` and `artifacts` on Mobile messages; `file_changes` on the CLI session (`Created` marks a generated file)                                                                 |
| Memory references                  | partly met  | `memoryCitations` in `web_messages.metadata`, written by `useChatStream.ts` and `local-turn.ts` and read by `MessageBubble.tsx`; `memoryCitations` on Mobile messages (`chatExecutionStore.ts`); not on the CLI session                                                    |
| Artifact references                | met         | `web_artifacts.conversation_id` (`apps/web/db/neon/0039_artifact_cloud_sync.sql`, written by `apps/web/app/api/chat/sync/route.ts`); `artifacts` on Mobile messages                                                                                                        |
| Approval state                     | met         | `requiresApproval` on Web tool entries and `cloudApproval` in `web_messages.metadata` (both written by `useChatStream.ts`); `ManagedSession.approvals` on the CLI (`apps/cli/src/app_server/cloud_turns/journal.rs`); `ToolCall.approvalDecision` on Mobile                |
| Cancellation/interruption state    | partly met  | `finishReason` `stopped` and the `stream_cancelled` truncation in `assistant-turn-persistence.ts`; run status `cancelled` in `agentActivity`; Mobile marks a turn the app exit stopped (`stoppedByAppExit` in `chatMessageStore.ts`); not found on the CLI session         |
| Sync scope                         | met         | `web_conversations.is_temporary`; Mobile `executionMode` picks the device store or the cloud store; the CLI syncs only Managed sessions (`sync_to_account` in `apps/cli/src/agent/mod.rs`, refused below Managed by `CloudClient::admit`)                                  |

### 9.2 Conversation Branching

AGI must support branches/forks because:

- Local to BYOK must preserve the original Local thread.
- Users need safe alternate attempts.
- Developers need multi-track debugging.
- Cloud handoff must not overwrite local context.

In-chat branches are `apps/web/lib/services/conversation-branch-service.ts`, stored in
`conversation_branches` (`apps/web/db/neon/0022_chat_features.sql`); Mobile forks carry
`parentConversationId` and `forkPointMessageId`; CLI forks carry `ManagedSession.fork`
(`ManagedSessionForkMetadata`). `HandoffDraft` is built for the Web preview (7.4) and never
stored. A CLI crossing fork (7.4) is that same fork record, written at the consented send
(`complete_pending_privacy_handoff` in `apps/cli/src/agent/mod.rs`), with the destination in
its `routing_authority` and the reviewed draft inside its first user message. Branch metadata must
record:

| Item                  | In the code | Where                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source session        | met         | `conversation_branches.source_conversation_id`; `parentConversationId` on Mobile; `fork.source_session_id` on the CLI                                                                                                                                                                                                                             |
| Selected context      | partly met  | the branch point (`branch_point_message_id`; `forkPointMessageId`; the CLI's `source_message_count`); a CLI crossing fork stores the selected messages only as text inside the reviewed draft, which is in its first user message, with no field naming them; the Web's selection for a crossing (`HandoffDraft.selectedContext`) is never stored |
| Trust boundary change | partly met  | a CLI crossing fork records its destination mode and provider (`routing_authority`) and its source (`fork.source_session_id`), whose file is left unchanged, so the from and to modes sit in two files and no field records the change; the Web stores nothing (`HandoffDraft.targetPrivacyMode` exists only in the unsaved preview)              |
| Provider/model change | partly met  | the branch is its own conversation with its own `model`; a CLI crossing fork also records the destination `routing_authority.provider`; no record of the change                                                                                                                                                                                   |
| Redaction result      | not met     | a CLI crossing fork stores the redacted text but no report of what was redacted (`redact_secrets`, called by `select_handoff_transcript` in `apps/cli/src/claude_parity.rs`, returns only the text); the Web preview shows `HandoffDraft.redactionReport` but nothing stores it                                                                   |
| User consent time     | partly met  | a CLI crossing fork is created at the consented send, so its `fork.forked_at` is the consent time, but every CLI fork sets that field and none is named for consent; nothing sets the Web's `HandoffDraft.consentedAt` (7.4)                                                                                                                      |

### 9.3 Tool Events

Tool events must be persisted as first-class items. Partly met: the Web keeps tool calls
in message metadata (`tools` and `agentActivity` in `web_messages.metadata`), not as rows of
their own; the CLI records them in its session events (`apps/cli/src/agent_events.rs`) and
Mobile as `toolCalls` on a message. The fields are:

| Item                                                                                         | In the code | Where                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool name                                                                                    | met         | `name` on each Web tool entry (`ToolEntry` in `apps/web/features/chat/types/message-metadata.ts`) and `agentActivity` tool entry; `ToolCall.name` on Mobile                                                                                                                                                   |
| Tool source: AGI local, provider-native, remote MCP, connector, browser, computer use, shell | partly met  | `category` on each `agentActivity` tool entry (`AgentEventToolCategory`: `mcp`, `connector`, `computer-use`, `shell`, `web-search` and others), set in `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts`; `connectorId` on Web tool entries; no field says whether AGI or the provider ran the tool |
| Arguments or redacted preview                                                                | met         | `args` and `parameters` on Web tool entries, `input` on `agentActivity`; `redact_args` in `apps/cli/src/agent_events.rs`, called from `apps/cli/src/agent/chat.rs`                                                                                                                                            |
| Approval state                                                                               | met         | `requiresApproval` on Web tool entries; `approval.decision` on `agentActivity` tool entries; `ToolCall.approvalDecision` on Mobile                                                                                                                                                                            |
| Execution result                                                                             | met         | `result` on Web tool entries, `output` on `agentActivity`; `ToolCall.result` on Mobile                                                                                                                                                                                                                        |
| Error                                                                                        | met         | `error` on Web tool entries, `agentActivity` and Mobile `ToolCall`                                                                                                                                                                                                                                            |
| Duration                                                                                     | partly met  | `durationMs`, set by `useChatStream.ts` when a tool finishes, and `elapsedMs` on `agentActivity` tool entries (`packages/client/client-runtime/src/agentActivity.ts`); not on Mobile `ToolCall`                                                                                                               |
| Provider/runtime used                                                                        | partly met  | stored per message (`web_messages.provider`), not per tool event                                                                                                                                                                                                                                              |
| Retention/storage label                                                                      | not met     | no field on Web tool entries, `agentActivity` or Mobile `ToolCall`                                                                                                                                                                                                                                            |

### 9.4 Files

Files must have (owners: `GeneratedFile` and `ProjectKnowledgeFile` in `suite-contracts.ts`;
chat uploads in `apps/web/db/neon/0422_chat_file_intakes.sql`). A generated file is stored
as `GeneratedFileWire` (`packages/contracts/cloud-contracts/src/generated-files.ts`) in its
message's `generatedFiles`, and the `GeneratedFile` record is rebuilt from it at render. A value
the file takes from its stored message counts as recorded; a value made up at render does not:

| Item                               | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File id                            | met         | `id`                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Name                               | met         | `fileName`, `file_name`                                                                                                                                                                                                                                                                                                                                                                                                             |
| MIME/type                          | met         | `mimeType`, `kind`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Size                               | met         | `byteCount`                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Source                             | met         | a chat upload records its `conversation_id`; a generated file is stored in its message's `generatedFiles`; `computeSessionId` is filled at render (`generated-<message id>` on the Web, empty on Mobile)                                                                                                                                                                                                                            |
| Surface                            | partly met  | `sourceSurface` is filled at render with the surface showing the file (`toGeneratedFile` in `MessageBubble.tsx`, `generatedFileArtifactsFromWire` on Mobile); neither the stored file record nor a chat upload records where the file came from                                                                                                                                                                                     |
| Trust mode                         | partly met  | a generated file takes its message's trust mode at render (`messageTrustBoundary` in `MessageBubble.tsx`); Mobile sets Managed as a constant at render (`generatedFileArtifactsFromWire`), which holds because only a Cloud turn produces generated files (the `x_generated_files` deltas of the cloud stream in `chatExecutionStore.ts`; a Local turn returns before it); a chat upload records only whether the chat is temporary |
| Storage location                   | met         | `uri`, `storageUri`, `staging_key`                                                                                                                                                                                                                                                                                                                                                                                                  |
| Scan/redaction status              | met         | `state`, `refusal_code` and `scan_job_id` on a chat upload                                                                                                                                                                                                                                                                                                                                                                          |
| Provider-upload status             | not met     | no field                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Deletion behavior                  | partly met  | a chat upload's objects are purged and stamped `objects_purged_at` (`apps/web/lib/server/chat-file-intake/store.ts`); for a generated file `retentionExpiresAt` and `deletedAt` are declared on `GeneratedFile`, read for the card's retention label, and set by nothing                                                                                                                                                            |
| Artifact relationship if generated | partly met  | `ArtifactManifest.generatedFileIds` is filled only by the internal Tauri build's local publish (`buildTrustBoundaryInput` in `packages/platform/artifacts/src/artifacts.ts`); on the Web a generated file and an artifact share only their message (`generatedFiles` in `web_messages.metadata`, `web_artifacts.message_id`)                                                                                                        |

### 9.5 Artifacts

Artifacts must have (owner: `web_artifacts` in `apps/web/db/neon/0039_artifact_cloud_sync.sql`,
written by `apps/web/app/api/chat/sync/route.ts`):

| Item                         | In the code | Where                                                                                                                                                                                                                                                                                                |
| ---------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact id                  | met         | `web_artifacts.id`                                                                                                                                                                                                                                                                                   |
| Title                        | met         | `web_artifacts.title`                                                                                                                                                                                                                                                                                |
| Type                         | met         | `web_artifacts.artifact_type`                                                                                                                                                                                                                                                                        |
| Source message/tool/session  | partly met  | conversation and message (`web_artifacts.conversation_id`, `message_id`); no tool or session field                                                                                                                                                                                                   |
| Generated files              | partly met  | as Artifact relationship in 9.4                                                                                                                                                                                                                                                                      |
| Preview renderer             | met         | `ArtifactRenderer.tsx` in unified-chat                                                                                                                                                                                                                                                               |
| Source view where applicable | partly met  | partial on Mobile, CLI, VS Code and Chrome (F026-04)                                                                                                                                                                                                                                                 |
| Version history              | partly met  | `apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx`; partial on Web, Desktop and Mobile, missing elsewhere (F026-05)                                                                                                                                                            |
| Copy/download/export actions | partly met  | partial on Chrome (F026-06)                                                                                                                                                                                                                                                                          |
| Share/publish state          | partly met  | `apps/web/db/neon/0095_published_artifacts.sql`; missing on Chrome (F026-07)                                                                                                                                                                                                                         |
| Error-fix loop               | partly met  | error and recovery panels; missing on CLI and VS Code, partial on Mobile and Chrome (F026-02)                                                                                                                                                                                                        |
| Retention/delete behavior    | partly met  | an artifact is deleted as a tombstone (`web_artifacts.deleted_at`) and has no retention field; a generated file's `retentionExpiresAt` is read for the card's retention label (`summarizeGeneratedFileBundle` in `suite-contracts.ts`, rendered by both `GeneratedFileCard.tsx`) but nothing sets it |

### 9.6 Memory

Memory must distinguish:

| Item                                    | In the code | Where                                                                                                                               |
| --------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Saved user memory                       | partly met  | `apps/web/features/settings/sections/MemorySection.tsx`; partial on CLI and Chrome (F039-04)                                        |
| Chat-history reference                  | met         | "Search past chats" in `MemorySection.tsx`                                                                                          |
| Project memory                          | partly met  | `apps/web/db/neon/0135_project_scoped_memory.sql`; partial on Web, Desktop, Mobile and CLI, missing on VS Code and Chrome (F039-08) |
| Temporary chat exclusion                | met         | `apps/web/lib/temporary-chat-policy.ts`                                                                                             |
| Imported memory from other AI providers | partly met  | `apps/web/features/settings/components/ImportMemoryDialog.tsx`; missing on VS Code and Chrome (F039-10)                             |
| Surface-specific local memory           | met         | the CLI's `apps/cli/src/memory.rs`; Mobile Local memory in `apps/mobile/src/features/memory/services/localMemoryWriter.ts`          |

Temporary chats must not update or reference memory unless the user explicitly changes
that behavior. Met: `temporary-chat-policy.ts` leaves memory out of a temporary turn.

### 9.7 Approvals

Approval prompts must be used for:

| Item                                                            | In the code | Where                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local to BYOK/Cloud crossing                                    | partly met  | the CLI asks by its reviewed draft and forks only when it is sent (7.4); the Web review dialog refuses the crossing at confirm, and the Managed-target review is mounted only in the internal Tauri build                                                                                    |
| External connector writes                                       | partly met  | write approval for connector tools; partial on CLI (F055-08)                                                                                                                                                                                                                                 |
| Browser actions on new/sensitive domains                        | met         | `apps/extension/src/features/options/site-permission-policy.ts`                                                                                                                                                                                                                              |
| Computer-use actions with real-world consequences               | met         | a native yes per run in `apps/desktop/electron/runtime/computerUseRuns.ts`                                                                                                                                                                                                                   |
| Shell/network/file operations outside safe defaults             | met         | `apps/cli/src/permissions.rs`; `developerApprovalAllows` in the Electron dispatcher                                                                                                                                                                                                          |
| Sending files/screenshots/local workspace context to a provider | partly met  | the CLI's reviewed draft leaves attached files out and says how many (`continue_with_handoff_draft`); the Web BYOK review in 7.4 refuses at confirm; the Managed-target review ("Review what leaves this device") is mounted only in the internal Tauri build (`CloudFolderAttachSheet.tsx`) |
| Cloud spend or usage-credit actions                             | met         | auto reload asks first (`useConfirmAction` in `apps/web/features/billing/components/AutoReloadPanel.tsx`); a purchase is a separate checkout step                                                                                                                                            |

Approval prompts must show the action, target, provider/tool, risk, scope, and
available choices. Partly met: tool events carry `riskLevel` and the choices
`allow_once`, `allow_session`, `always_allow_workspace`, `always_allow_site` and `deny`
(`PermissionDecision` in `suite-contracts.ts`); no shared prompt shows all six parts.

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

| ID          | Requirement                                                                                                   | Acceptance                                                                                                                                                       | Owner                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| DT-ACC-001  | A Free account signs in inside the Desktop window and reaches Cloud chat.                                     | From a fresh install, sign-in ends in the Cloud chat on the Free plan.                                                                                           | `commercial.md`, Free On Each Surface; section 23.4                      |
| DT-CHAT-001 | A Free Cloud turn streams and settles in the Desktop window.                                                  | As W-CHAT-001, in the Electron window.                                                                                                                           | section 23.4                                                             |
| DT-CODE-001 | AGI Code runs a session on a Local model or the person's own key on every plan.                               | With no paid plan, an AGI Code session on a Local model or own key answers and edits files in an approved folder.                                                | `commercial.md`, Free On Each Surface (owner minimum)                    |
| DT-CODE-002 | AGI Code sessions are the same sessions the CLI and VS Code see. Unknown for the new AGI Code window (below). | A session started in Desktop AGI Code resumes by its ID from the CLI on the same machine, and the reverse.                                                       | `definition.md`, Continuity And Reuse Lock                               |
| DT-CODE-003 | Cloud chat and AGI Code stay separate trust domains.                                                          | No Cloud chat appears as a developer session or the reverse without an explicit handoff that shows a preview and asks consent.                                   | `definition.md`, Continuity And Reuse Lock                               |
| DT-REL-001  | The site offers Desktop only once a signed installer is published.                                            | `SURFACE_STATUS.desktop`, a hand-set constant, stays Coming soon and the site offers no Desktop download until the release API lists a verified installer asset. | `definition.md`, Current Code Position; `apps/web/lib/surface-status.ts` |

DT-CODE-002 describes the hosted Code tab, whose local sessions run in the bundled CLI's host. The new
AGI Code window (`apps/desktop/electron/agiCode`) is implemented on main, off by default and not
packaged, and keeps its threads in its own data folder (`agiCodeHome` in
`apps/desktop/electron/agiCode/program.ts`). Whether a session moves between that window and the CLI in
both directions is unknown. A run on one computer, both ways, would settle it; what the code shows so
far is in `docs/architecture/agi-code.md`.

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
- Durable multi-step tasks and AGI Code task surfaces inside the same product home.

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

Settings status is read on the Web settings modal, which the public Desktop window also
shows (`apps/web/features/settings/sections/`), and on the CLI, Chrome and Mobile where a
row says so. Panels that exist only in `apps/desktop/src/features/settings/` render in the
internal Tauri build, never in the public Desktop (`AGENTS.md` section 5), and do not
count. A section 16 row reports that settings owner only and gives no ledger split unless it
cites a feature ID; the
same capability's per-surface status is in sections 9.6, 18 and 19, so a setting can be
met here while the capability is partly met there.

### 16.1 General

General settings must include:

| Item                            | In the code | Where                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile                         | met         | profile photo in `GeneralSection.tsx`                                                                                                                                                                                                                                                                                                                    |
| Full name                       | met         | `GeneralSection.tsx`                                                                                                                                                                                                                                                                                                                                     |
| What AGI should call the user   | met         | "What should AGI call you?" in `PersonalizationSection.tsx`                                                                                                                                                                                                                                                                                              |
| Work description                | met         | "What best describes your work?" in `PersonalizationSection.tsx`                                                                                                                                                                                                                                                                                         |
| Instructions for AGI            | met         | `PersonalizationSection.tsx`                                                                                                                                                                                                                                                                                                                             |
| Preferences                     | met         | response style, length, formatting and language in `PersonalizationSection.tsx`                                                                                                                                                                                                                                                                          |
| Voice                           | met         | `VoiceSection.tsx`; read-aloud voice in `GeneralSection.tsx`                                                                                                                                                                                                                                                                                             |
| Voice speed                     | met         | "Read-aloud speed" in `GeneralSection.tsx`                                                                                                                                                                                                                                                                                                               |
| Notifications                   | met         | `NotificationsSection.tsx`                                                                                                                                                                                                                                                                                                                               |
| Response/completion preferences | met         | "Reply ready" in `NotificationsSection.tsx`; `apps/web/features/chat/lib/completion-notification.ts`                                                                                                                                                                                                                                                     |
| Code preferences                | partly met  | code wrapping and theme in `AppearanceSection.tsx`; Mobile `apps/mobile/src/features/settings/code/`                                                                                                                                                                                                                                                     |
| Code permission requests        | partly met  | approval defaults in `apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx`; no code-specific setting                                                                                                                                                                                                                                     |
| Emails from AGI Code            | not met     | no setting found                                                                                                                                                                                                                                                                                                                                         |
| On the web                      | not met     | no setting found for AGI Code sessions on the web                                                                                                                                                                                                                                                                                                        |
| Dispatch                        | not met     | built, Coming soon: Mobile's sender (`sendDispatchTask` in `apps/mobile/services/companion.ts`) returns nothing while `FEATURES.dispatch` and `FEATURES.companion` are `false` (`apps/mobile/lib/v1FeatureFlags.ts`); the Web's `RemoteComputerPage` shows Coming soon unless `remoteControlReleased()` (E31); the `cowork` settings panel is Tauri-only |
| Dispatch messages               | not met     | no setting found                                                                                                                                                                                                                                                                                                                                         |

Appearance settings are their own page (owner decision, 2026-11-19) and must include the
items below. All met in `apps/web/features/settings/sections/AppearanceSection.tsx`.

| Item           | In the code | Where                  |
| -------------- | ----------- | ---------------------- |
| Theme          | met         | "Theme"                |
| Accent colour  | met         | "Accent colour"        |
| Contrast       | met         | "Contrast"             |
| Motion         | met         | "Motion"               |
| Chat font      | met         | "Chat font"            |
| Chat text size | met         | "Chat text size"       |
| Code wrapping  | met         | "Wrap long code lines" |
| Code theme     | met         | "Code theme"           |

### 16.2 Account

Account settings must include:

| Item                                                            | In the code | Where                                                                                                                                                                                     |
| --------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Log out of all devices                                          | met         | `SecuritySection.tsx`, pointed to from `AccountSection.tsx`                                                                                                                               |
| Delete account                                                  | met         | `AccountSection.tsx`                                                                                                                                                                      |
| Subscription cancellation warning before delete when applicable | partly met  | an App Store or Google Play subscription gets a cancel link after the deletion is scheduled (`delete-account-store-billing-link` in `AccountSection.tsx`); no warning before delete found |
| Organization ID when applicable                                 | met         | `AccountSection.tsx`, shown only when the account is in an organization                                                                                                                   |
| Active sessions                                                 | met         | `AccountSection.tsx`, `SecuritySection.tsx`                                                                                                                                               |
| Device                                                          | met         | session row                                                                                                                                                                               |
| Location                                                        | met         | session row                                                                                                                                                                               |
| Created                                                         | met         | session row                                                                                                                                                                               |
| Updated                                                         | met         | session row, labelled "Last active"                                                                                                                                                       |

### 16.3 Privacy

Privacy settings must include:

| Item                                  | In the code | Where                                                                                                                                            |
| ------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Location                              | not met     | deliberately absent: no location data is collected, so a toggle would be a dead control (`AGENTS.md` section 9; comment in `PrivacySection.tsx`) |
| Metadata                              | not met     | as Location: the location-metadata toggle was removed for the same reason                                                                        |
| Help improve AGI                      | met         | "Use my chats" and "Use my voice" in `PrivacySection.tsx`                                                                                        |
| Data export                           | met         | `apps/web/features/settings/components/DataExportRow.tsx`                                                                                        |
| Shared chats                          | met         | `SharedLinksSection.tsx`, linked from Privacy                                                                                                    |
| Memory preferences                    | met         | `MemorySection.tsx`                                                                                                                              |
| Search/reference chats                | met         | "Search past chats" in `MemorySection.tsx`                                                                                                       |
| Generate memory from chat history     | met         | "Save memories from chats" in `MemorySection.tsx`                                                                                                |
| View/manage memory                    | met         | `MemorySection.tsx`                                                                                                                              |
| Import memory from other AI providers | met         | `ImportMemoryDialog.tsx`                                                                                                                         |

### 16.4 Billing

Billing settings must include the items below (owner:
`apps/web/features/settings/sections/BillingSection.tsx`):

| Item                                 | In the code | Where                                                                      |
| ------------------------------------ | ----------- | -------------------------------------------------------------------------- |
| Current plan                         | met         | plan and status                                                            |
| Adjust plan                          | met         | `canAdjustPlan`                                                            |
| Stripe/payment link where applicable | met         | Manage billing opens the Stripe portal                                     |
| Invoices                             | met         | invoice list                                                               |
| Date due                             | not met     | each invoice row shows its date (`created_at`), not a due date             |
| Total                                | met         | the invoice amount (`formatBillingMoney`)                                  |
| Status                               | met         | the invoice `status`                                                       |
| Action                               | met         | Pay for an open invoice, View otherwise, both opening `hosted_invoice_url` |

No new paid subscription or upgrade is sold before 2027-01-01 (R-07); until the
founder opens purchasing, checkout ends at the waitlist or needs an access code
(`commercial.md`, Paid Acquisition Gate).

### 16.5 Usage

| ID         | Requirement                                                                                                                                                                                       | Acceptance                                                                                                                                                                                         | Owner                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-USE-001  | A paid plan's usage shows each active window as a percentage used and its reset time.                                                                                                             | The screen lists the current session (absent on Ultra), the rolling week and the billing period, each with a percentage and a reset time.                                                          | D-2026-12-01-09; `packages/contracts/types/src/managed-usage-limits.ts`                                                                                                                |
| U-USE-002  | No client receives or can reconstruct plan allowance units, provider cost or the unit-to-currency conversion.                                                                                     | The usage response for a plan carries percentages and reset times only; no plan figure is shown in credits.                                                                                        | D-2026-12-01-09; `definition.md`, Billing and Usage                                                                                                                                    |
| U-USE-003  | A Free account's usage screen shows Upgrade only where a plan can be bought or its waitlist joined.                                                                                               | On Web and Desktop the Free usage screen shows Upgrade and no meter. Chrome has no usage screen. Mobile shows the plan and reset time (open question 14).                                          | R-05; D-2026-12-02-06; `commercial.md`, Free Plan                                                                                                                                      |
| U-CRED-001 | Purchased credits, their balance, the spend limit and auto reload appear only for an account billed by Stripe, Apple or Google and, once credits without a plan are released, for a Free account. | Any other account sees who manages its credits instead; while `platform.pay_per_use` is off, a Free account is offered no purchase; purchased credits are never spent while usage credits are off. | `commercial.md`, Allowance And Purchased Balance; D-2026-12-24-06; `docs/architecture/credits.md`, Credits without a plan (implemented on main, switched off, awaiting migration 0488) |

### 16.6 Capabilities

Capabilities must include (owner: `apps/web/features/settings/sections/CapabilitiesSection.tsx`):

| Item                   | In the code | Where                                                                                                                                   |
| ---------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Tool access mode       | met         | Tool access: Auto, On demand, Always available (`TOOL_ACCESS_MODES` in `packages/contracts/cloud-contracts/src/tool-access-setting.ts`) |
| Load tools when needed | met         | On demand                                                                                                                               |
| Connector discovery    | not met     | no setting found                                                                                                                        |
| Visuals                | met         | "Artifacts and visualizations"                                                                                                          |
| Artifacts              | met         | "Artifacts"                                                                                                                             |
| AI-powered artifacts   | partly met  | artifacts can call a model (`apps/web/app/api/artifacts/runtime/`); no setting turns it on or off                                       |
| Inline visualizations  | met         | "Inline visualizations"                                                                                                                 |
| Code execution         | met         | "Cloud code execution and file creation"                                                                                                |
| File creation          | met         | the same switch                                                                                                                         |
| Network egress         | partly met  | the sandbox reaches only GitHub, npm and PyPI, stated beside the switch; not configurable                                               |
| Domain allow list      | not met     | no setting found                                                                                                                        |
| Skills                 | met         | its own built-in section (`skills` in `WEB_SETTINGS_BUILT_IN_SECTIONS`)                                                                 |

### 16.7 Connectors

Connectors must include (owner: `apps/web/features/connectors/`, rendered as the
built-in Connectors section). The ledger rates the feature partial on Web (F010-07) for two
gaps its feature page names: no default among several connected accounts of one service
(Configure below) and plugin permissions shown only in an optional install notice (section 19, Permissions);
the per-surface split is in section 19. Connectors as a whole are Coming soon
(`CONNECTOR_RELEASE_STATE`); only the `SELECTIVELY_RELEASED_CONNECTOR_IDS` connect, each where this deployment has set up what it needs. Others (Slack, GitHub, GitHub MCP, Microsoft 365, Outlook, OneDrive, SharePoint, Teams, Asana, HubSpot, Dropbox, Docusign and Stripe) are built and tested but never connected end to end, so they are held back until each has been. ClickUp, Confluence, Jira and PostHog came off the list after the proving session of 2026-12-20, until their findings are fixed:

| Item                                   | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory                              | met         | `apps/web/features/directory/services/connectors-directory.ts`                                                                                                                                                                                                                                                                                                                                                                                              |
| Search                                 | met         | `hooks/use-connectors.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Categories                             | met         | `data/connectors.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Connected list                         | met         | `hooks/useConnectorsSettingsAdapter.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Details                                | met         | `hooks/useConnectorsSettingsAdapter.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Configure                              | partly met  | `hooks/useConnectorsSettingsAdapter.tsx`; no way to pick a default among several connected accounts of one service (gap in the F010-07 feature page, which the ledger rates partial on Web)                                                                                                                                                                                                                                                                 |
| Disconnect/uninstall                   | met         | `hooks/use-connectors.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| OAuth/custom auth                      | partly met  | OAuth (`apps/web/app/api/connectors/oauth/`) connects the `SELECTIVELY_RELEASED_CONNECTOR_IDS` (`packages/contracts/types/src/connector-release.ts`); built, Coming soon: a custom connector (`createCustomConnector` in `apps/web/lib/connectors/custom-connector-creation.ts`) refuses through `assertConnectorsReleased`, and the settings offer no way to add one while `CONNECTOR_RELEASE_STATE` is `coming_soon` (`useConnectorsSettingsAdapter.tsx`) |
| MCP servers                            | partly met  | the released directory connectors are remote MCP servers (for example `linear` in `apps/web/lib/connectors/directory/sources/first-party.json`); built, Coming soon: adding a custom MCP server and publishing a workspace server (`apps/web/app/api/settings/organization/mcp/route.ts`) refuse through `assertConnectorsReleased`                                                                                                                         |
| Per-tool permissions                   | met         | `components/ToolPermissionsPanel.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Logs                                   | met         | `components/ConnectorCallLog.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Admin/policy controls where applicable | met         | `apps/web/db/neon/0340_workspace_connector_tool_rules.sql`; `WorkspacePolicySection.tsx`                                                                                                                                                                                                                                                                                                                                                                    |

### 16.8 AGI Code

AGI Code settings must include the items below. The public settings are in the hosted
AGI Code page (`apps/web/features/code/`) and the Desktop host
(`apps/web/features/desktop-host/`); the CLI takes most of them as flags or config.

| Item                              | In the code | Where                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Appearance/interface/form         | not met     | no AGI Code-specific setting found                                                                                                                                                                                                                                                                                                                                               |
| Transcript text size              | partly met  | the Chat text size setting (`ChatTextSizeRow` in `AppearanceSection.tsx`) scales `.prose` and fenced code blocks (`.code-block-body` in `apps/web/app/globals.css`); the AGI Code transcript renders replies through `MarkdownContent`, so its code blocks follow the setting, but reply text sits in `.reply` at a fixed 16px (`CloudCodePage.module.css`) outside any `.prose` |
| Session state classification      | partly met  | sessions are classified in `apps/web/features/code/components/CodeTranscript.tsx`; no setting                                                                                                                                                                                                                                                                                    |
| Local sessions allowed            | not met     | no setting found; `apps/web/features/code/local-code.ts` runs local sessions whenever the Desktop host is present                                                                                                                                                                                                                                                                |
| Bypass permissions mode           | met         | `LocalTurnControls.tsx` and `local-code.ts`; the CLI's permission modes (`apps/cli/src/permissions.rs`)                                                                                                                                                                                                                                                                          |
| Remote control default            | not met     | built, Coming soon: `apps/web/features/desktop-host/components/RemoteControlSection.tsx` renders only `RemoteControlComingSoon` while `REMOTE_CONTROL_RELEASE_STATE` is `coming_soon` (`packages/contracts/types/src/remote-control-release.ts`, decision E31)                                                                                                                   |
| Draw attention on notifications   | met         | `DesktopSettingsSection.tsx`                                                                                                                                                                                                                                                                                                                                                     |
| Worktree location                 | met         | `apps/web/features/code/components/LocalWorktreePreferences.tsx`; `apps/desktop/electron/runtime/workspaceStore.ts`                                                                                                                                                                                                                                                              |
| Branch prefix                     | met         | `worktreeBranchPrefix` in `LocalWorktreePreferences.tsx`                                                                                                                                                                                                                                                                                                                         |
| Preview first                     | not met     | no setting found                                                                                                                                                                                                                                                                                                                                                                 |
| Persist preview sessions          | not met     | no setting found                                                                                                                                                                                                                                                                                                                                                                 |
| Create pull request automatically | not met     | no setting found                                                                                                                                                                                                                                                                                                                                                                 |
| Autofix pull request              | not met     | no setting found                                                                                                                                                                                                                                                                                                                                                                 |
| Auto-archive after PR             | met         | `LocalWorktreePreferences.tsx`; `apps/desktop/electron/runtime/sessionAutoArchive.ts`                                                                                                                                                                                                                                                                                            |
| Authorization tokens              | not met     | no setting found                                                                                                                                                                                                                                                                                                                                                                 |
| Dispatch/co-dispatch              | not met     | as Dispatch in 16.1                                                                                                                                                                                                                                                                                                                                                              |

### 16.9 AGI Extension

AGI Extension settings (section `agi-in-chrome`) must include the items below. The
extension's own settings page is `apps/extension/src/features/options/`; the Desktop host
shows its pairing (`BrowserPairingSection.tsx`).

| Item                            | In the code | Where                                                                                                                                                                                                                                                  |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Extension connected status      | met         | `apps/extension/src/features/native-bridge/pairing.ts`; `BrowserPairingSection.tsx`                                                                                                                                                                    |
| Native host status              | met         | `apps/extension/src/features/native-bridge/reconnect.ts`                                                                                                                                                                                               |
| Site permissions                | met         | `options/site-permission-policy.ts`                                                                                                                                                                                                                    |
| Allowlist                       | met         | `options/site-allowlist.ts`                                                                                                                                                                                                                            |
| Blocklist                       | met         | `apps/extension/src/features/site-policy/userBlocklist.ts`                                                                                                                                                                                             |
| Browser history permission      | met         | `options/history-access-row.ts`                                                                                                                                                                                                                        |
| Browser action mode             | met         | the "Browser control" select (Auto, Ask first, Full access, Yolo) in `options/site-permission-policy.ts`, mounted by `apps/extension/src/options.ts`; modes in `BrowserPermissionMode` (`apps/extension/src/features/computer-use/askBeforeActing.ts`) |
| File URL access                 | partly met  | file pages are handled in `apps/extension/src/features/side-panel/surface-policy.ts`; no setting                                                                                                                                                       |
| Saved prompts                   | partly met  | shortcuts in `options/shortcuts-section.ts`                                                                                                                                                                                                            |
| Workflow recording              | partly met  | saved shortcuts replay on a schedule (`apps/extension/src/features/background/scheduled-shortcut-replay.ts`); no recorder                                                                                                                              |
| Memory/browser context controls | partly met  | `options/data-handling-section.ts`                                                                                                                                                                                                                     |

### 16.10 Extensions

Extensions settings must include the items below. On the public Desktop, local
extensions are local MCP servers in
`apps/web/features/desktop-host/components/LocalMcpSettings.tsx`. The named entries are
examples or requirements: that is open (section 25).

| Item                       | In the code | Where                                                                                                                      |
| -------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| Installed local extensions | met         | `LocalMcpSettings.tsx`                                                                                                     |
| Filesystem                 | met         | folder access in `apps/web/features/desktop-host/components/LocalAccessSection.tsx`                                        |
| Context7                   | partly met  | listed as a remote connector (`apps/web/lib/connectors/directory/sources/vendor-directory.json`), not as a local extension |
| Desktop commander          | not met     | not listed                                                                                                                 |
| Apify                      | partly met  | as Context7                                                                                                                |
| App notes                  | not met     | not listed                                                                                                                 |
| Excel/local app connectors | not met     | not listed as a local extension                                                                                            |
| Configure                  | met         | `LocalMcpSettings.tsx`                                                                                                     |
| Details                    | met         | `LocalMcpSettings.tsx`                                                                                                     |
| Uninstall                  | met         | Remove in `LocalMcpSettings.tsx`                                                                                           |

### 16.11 Developer

Developer settings must include the items below. No public app has a Developer settings
panel; the CLI covers most items as commands.

| Item                      | In the code | Where                                                                                    |
| ------------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| MCP config/logs           | partly met  | `agi mcp` (`apps/cli/src/mcp/`); local servers in `LocalMcpSettings.tsx`; no log view    |
| Hooks                     | partly met  | `agi hooks`                                                                              |
| Skills                    | met         | Skills section; the CLI's `apps/cli/src/skills.rs`                                       |
| Plugins                   | met         | Plugins section; `agi plugin`                                                            |
| Provider diagnostics      | partly met  | `agi doctor` (`apps/cli/src/doctor.rs`)                                                  |
| Feature flags             | partly met  | `agi features`                                                                           |
| Local runtime logs        | partly met  | the Desktop app menu (`apps/desktop/electron/appMenu.ts`)                                |
| Sandbox/network allowlist | partly met  | `agi sandbox` (`apps/cli/src/sandbox.rs`)                                                |
| Crash reports             | met         | "Share crash and error reports" in `PrivacySection.tsx`; `apps/cli/src/crash_reports.rs` |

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

Generated outputs must track (owners: `GeneratedFile`, `ComputeSession` and
`ArtifactManifest` in `packages/contracts/types/src/suite-contracts.ts`; stored as
`GeneratedFileWire` in the message's `generatedFiles`, 9.4):

| Item                        | In the code | Where                                                                                                                                                                                                                                       |
| --------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source prompt               | not met     | no field                                                                                                                                                                                                                                    |
| Source model/provider       | met         | the file's message records the model (`model` on `web_messages`) and the Web shows its provider (`ProvenanceFooter.tsx`); `ComputeSession.provider` and `model` are filled only by the internal Tauri build's local publish                 |
| Compute/session route       | partly met  | the trust mode comes from the file's message (`messageTrustBoundary` in `MessageBubble.tsx`), but no compute session is stored: `computeSessionId` is made up at render (`generated-<message id>` in `toGeneratedFile`)                     |
| File type                   | met         | `kind`, `mimeType`                                                                                                                                                                                                                          |
| Storage location            | met         | `uri` on each generated file; `GeneratedFile` has no storage-scope field                                                                                                                                                                    |
| Checksum                    | met         | `checksumSha256`                                                                                                                                                                                                                            |
| Preview renderer            | met         | the card previews the file from its `uri` (`canPreview` in `summarizeGeneratedFileBundle`); `previewDerivatives` is never filled                                                                                                            |
| Version                     | partly met  | stored files carry `version` and `parent_version_id` (`apps/web/db/neon/0257_file_versions_and_lineage.sql`); the shared record does not                                                                                                    |
| Retention/deletion behavior | partly met  | `retentionExpiresAt` and `deletedAt` are declared on `GeneratedFile` and `ComputeSession`; `retentionExpiresAt` is read for the card's retention label, but nothing sets either for a generated file                                        |
| Privacy/trust mode          | met         | `privacyMode`, taken from the file's message at render (9.4 Trust mode: the Web reads it from the stored message, and Mobile's constant Managed holds because only Cloud turns produce generated files; 9.4 is partly met for chat uploads) |

Artifact UI must include:

| Item                                  | In the code | Where                                                                 |
| ------------------------------------- | ----------- | --------------------------------------------------------------------- |
| Side panel or equivalent              | partly met  | missing on CLI, partial on VS Code and Chrome (F007-02)               |
| Preview/source switch when applicable | partly met  | partial on Mobile, CLI, VS Code and Chrome (F026-04)                  |
| Copy                                  | partly met  | partial on Chrome (F026-06)                                           |
| Download/export                       | partly met  | partial on Chrome (F026-06)                                           |
| Version history                       | partly met  | `ArtifactVersionHistory.tsx`; partial or missing everywhere (F026-05) |
| Error-fix loop                        | partly met  | missing on CLI and VS Code, partial on Mobile and Chrome (F026-02)    |
| Share/publish controls where allowed  | partly met  | missing on Chrome (F026-07)                                           |

### 17.1 Visual Artifact And Design Workspace

The Claude Design reference folder introduces a deeper artifact mode that AGI
must track as a future suite requirement. It is not Mobile v1 scope unless the
founder explicitly narrows it into a small preview/share feature. None of it is built:
the design canvas is missing on every surface (F032-03).

AGI's visual artifact/design workspace must support:

| Item                                                                                     | In the code | Where                                                                                                                                   |
| ---------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Infinite or large pan/zoom canvas                                                        | not met     | F032-03                                                                                                                                 |
| Fixed-size artboards for screens, slides, documents, or generated views                  | not met     |                                                                                                                                         |
| Layers/assets/files panel                                                                | not met     |                                                                                                                                         |
| Properties panel for selected object position, size, color, typography, and opacity      | not met     |                                                                                                                                         |
| Prototype/preview mode for connected screens or deck-like flows                          | not met     |                                                                                                                                         |
| Slide deck and design export where the generated format supports it                      | partly met  | decks export from the presentation workspace, not from a design canvas; partial on Mobile, missing on CLI, VS Code and Chrome (F030-11) |
| Multi-artboard versioning/history                                                        | not met     |                                                                                                                                         |
| Regenerate/iterate selected artboard or selected object                                  | not met     |                                                                                                                                         |
| Trust labels for the model/provider/tool route that created each generated design object | not met     |                                                                                                                                         |
| Storage, share, publish, and delete controls that follow artifact retention rules        | not met     |                                                                                                                                         |

This workspace must use AGI-owned interaction and visual design. It may follow
standard canvas/artboard conventions, but must not copy proprietary Claude
screens, icons, wording, or assets.

## 18. Memory Requirements

Memory must be explicit and controllable. The Web owner is
`apps/web/features/settings/sections/MemorySection.tsx`.

Required memory features:

| Item                                  | In the code | Where                                                                                                              |
| ------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| View memory                           | partly met  | `MemorySection.tsx`; partial on CLI and Chrome (F039-04)                                                           |
| Add/edit/delete memory                | met         | `MemorySection.tsx`; `MemoryEditor.tsx` in unified-chat                                                            |
| Disable memory                        | partly met  | "Persistent memory"; missing on Chrome, partial elsewhere (F039-01)                                                |
| Reference chat history toggle         | met         | "Search past chats"                                                                                                |
| Generate memory from history toggle   | met         | "Save memories from chats"                                                                                         |
| Project memory boundary               | partly met  | `0135_project_scoped_memory.sql`; partial on Web, Desktop, Mobile and CLI, missing on VS Code and Chrome (F039-08) |
| Temporary chat exclusion              | met         | `apps/web/lib/temporary-chat-policy.ts`                                                                            |
| Import memory from other AI providers | partly met  | `ImportMemoryDialog.tsx`; missing on VS Code and Chrome (F039-10)                                                  |

Memory import should provide (owner: `apps/web/features/settings/components/ImportMemoryDialog.tsx`):

| Item                                          | In the code | Where                                                                            |
| --------------------------------------------- | ----------- | -------------------------------------------------------------------------------- |
| Instructions/prompt for the other AI provider | met         | "Copy prompt"                                                                    |
| Paste/upload/import screen                    | met         | paste box and file input                                                         |
| Parsed candidate memories                     | met         | candidate list                                                                   |
| Dedupe                                        | met         | duplicates are marked and skipped; `0409_memory_import_workspace_unique_key.sql` |
| Edit before save                              | partly met  | each candidate can be left out; no candidate text editing found                  |
| Approve all/start import                      | met         | select all and import                                                            |

Memory must never silently absorb Local-only sensitive data into synced/global memory.
Partly met: Mobile writes Local memory on the device (`localMemoryWriter.ts`); the Local
contract's `syncsAcrossDevices: false` has no reader, and no memory-specific guard was
found.

## 19. Connectors, MCP, Plugins, And Skills

AGI connectors should be MCP-first where possible.

Connector requirements. The Web owner is 16.7. The ledger rates the connectors, plugins
and skills feature built on Desktop, partial on Web, Mobile and CLI, and missing on VS Code
and Chrome (F010-07), so no item is met on every surface:

| Item                          | In the code | Where                                                                                                                                                                                                                                     |
| ----------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory                     | partly met  | 16.7 Directory on Web and Desktop; partial on Mobile and CLI, missing on VS Code and Chrome (F010-07)                                                                                                                                     |
| Search                        | partly met  | 16.7 Search on Web and Desktop; as Directory for the other surfaces (F010-07)                                                                                                                                                             |
| Categories                    | partly met  | 16.7 Categories on Web and Desktop; as Directory for the other surfaces (F010-07)                                                                                                                                                         |
| Auth setup                    | partly met  | 16.7 OAuth/custom auth on Web and Desktop, where OAuth covers only the released connectors and custom auth is Coming soon; partial on Mobile and CLI, which has no connect or reconnect command; missing on VS Code and Chrome (F010-07)  |
| Permissions                   | partly met  | 16.7 Per-tool permissions on Web and Desktop, though on Web plugin permissions show only in an optional install notice; partial on Mobile and CLI, missing on VS Code and Chrome (F010-07); tool permissions are partial on CLI (F055-08) |
| Tool list                     | partly met  | each connected app's tools in `components/ToolPermissionsPanel.tsx` on Web and Desktop; as Directory for the other surfaces (F010-07)                                                                                                     |
| Per-tool approve/deny         | partly met  | Allow, Ask or Deny per tool, checked by the server before each connector call; partial on CLI (F055-08)                                                                                                                                   |
| Logs                          | partly met  | 16.7 Logs on Web and Desktop; as Directory for the other surfaces (F010-07)                                                                                                                                                               |
| Disconnect/delete behavior    | partly met  | 16.7 Disconnect/uninstall on Web and Desktop; as Directory for the other surfaces (F010-07)                                                                                                                                               |
| Admin policy where applicable | partly met  | 16.7 Admin/policy controls on Web and Desktop; as Directory for the other surfaces (F010-07)                                                                                                                                              |

Tool access modes (`TOOL_ACCESS_MODES` in
`packages/contracts/cloud-contracts/src/tool-access-setting.ts`, applied by
`toolSchemaBudgetFor` in the gateway's `tool-schema-loader.ts`):

| Item                                       | In the code | Where                                                               |
| ------------------------------------------ | ----------- | ------------------------------------------------------------------- |
| Off                                        | not met     | no `off` mode                                                       |
| Ask/load when needed                       | met         | `on_demand`                                                         |
| Auto-load safe tools                       | partly met  | `auto` loads the most relevant tools within a budget, not by safety |
| Always available for selected conversation | partly met  | `always` applies to the account, not to one conversation            |

Skills requirements:

| Item                                    | In the code | Where                                                                                                           |
| --------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| User skills                             | met         | `apps/web/db/neon/0318_user_skill_files.sql`; Skills section                                                    |
| Project skills                          | partly met  | the CLI (`apps/cli/src/skills.rs`); not found on the Web                                                        |
| Marketplace/plugin skills               | partly met  | `apps/web/lib/services/plugin-installation-service.ts`; partial on CLI and VS Code, missing on Chrome (F054-02) |
| Versioning                              | partly met  | content hashes in `packages/tools/skills/src/integrity.ts`; no version a person can pick                        |
| Invocation from slash menu or plus menu | met         | `SlashCommandMenu.tsx` and `SkillMentionPicker.tsx` in unified-chat                                             |
| Scope and permissions                   | partly met  | allowed tools are validated in `packages/tools/skills/src/validation.ts`; no per-skill permission setting       |

Plugins requirements:

| Item                                                        | In the code | Where                                                                                         |
| ----------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| Install                                                     | met         | `plugin-installation-service.ts`; `apps/cli/src/installs.rs`                                  |
| Enable/disable                                              | met         | `apps/web/features/plugins/client/installation-settings.ts`                                   |
| Update                                                      | met         | `installation-settings.ts`; `installs.rs`                                                     |
| Uninstall                                                   | met         | `installation-settings.ts`; `installs.rs`                                                     |
| Namespacing                                                 | not met     | no namespacing rule found in `apps/cli/src/features/plugins/` or `apps/web/features/plugins/` |
| Marketplace/source controls                                 | met         | `apps/cli/src/cloud/marketplaces.rs`; `agi marketplace`                                       |
| Included MCP servers, skills, hooks, subagents, and prompts | met         | the plugin manifest in `apps/cli/src/features/plugins/plugins.rs`                             |

## 20. Scheduled Tasks, Dispatch, And Automations

AGI should support recurring and long-running work across the suite. Free
Cloud chat is open to every signed-in account (D-2026-12-01-01); scheduled
tasks and multi-step tasks start at Premium (D-2026-12-01-05; catalog `maxScheduledTasks`
and `agi_work`).
Paid plans and paid-only execution remain entitlement-gated, and new paid
acquisition remains waitlist/access-code gated.

Required concepts:

| Item                                                        | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local scheduled task                                        | met         | `apps/cli/src/schedules.rs`; `localRoutineService` on the Desktop (`apps/desktop/electron/runtime/dispatcher.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Cloud routine (Premium and up; Free has no scheduled tasks) | met         | `apps/web/app/api/schedules/`; `apps/web/lib/services/schedule-service.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Thread automation                                           | not met     | a run writes its answer into a new chat (`writeScheduleRunIntoChat` in `schedule-service.ts`); no schedule attaches to an existing thread                                                                                                                                                                                                                                                                                                                                                                                           |
| Project automation                                          | partly met  | schedules filter by project (`projectId` in `apps/web/app/api/schedules/route.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Dispatch from mobile/web to Desktop                         | not met     | built, Coming soon: Mobile's `sendDispatchTask` (`apps/mobile/services/companion.ts`) returns null while `FEATURES.dispatch` and `FEATURES.companion` are `false` (`apps/mobile/lib/v1FeatureFlags.ts`); the Web's `RemoteComputerPage` refuses and the Desktop never advertises pairing (`remoteControlAvailable` in `apps/desktop/electron/remote/remoteControlService.ts`) while `REMOTE_CONTROL_RELEASE_STATE` is `coming_soon` (E31); the report contract is `DISPATCH_TASK_REPORT` in `packages/contracts/local-runtime/src/` |
| Run history                                                 | met         | `apps/web/app/api/schedules/[id]/runs/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Pause/resume/delete                                         | met         | `is_enabled` and `paused_reason` in `schedule-service.ts`; `agi schedules pause` and `resume`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Notification                                                | met         | "Scheduled task finished" in `NotificationsSection.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Permission review                                           | met         | `apps/web/db/neon/0308_schedule_run_approval.sql`; approval fields in `schedule-service.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Worktree/session isolation when editing files               | not met     | none found in `schedule-service.ts`, `apps/web/lib/services/scheduled-agent-executor.ts` or `apps/cli/src/schedules.rs`                                                                                                                                                                                                                                                                                                                                                                                                             |

Mobile v1 only needs the pieces required for Cloud sign-in and future Dispatch
readiness. Desktop and CLI carry the deeper automation workflows later.

## 21. Privacy, Security, And Safety

### 21.1 Local Privacy

Local mode must be tested for the items below. The tests and guards are
`check:trust-boundaries` and `trust-boundary.test.ts` in Web, Mobile, Chrome and VS Code;
`check:rust-egress-boundary` covers only the internal Tauri build. The Local contract in `trust-mode-contract.ts` is declared but
not read in production (7), so it is not cited as evidence here.

| Item                                           | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No hidden provider calls                       | met         | the guards above; `guardedFetch` on Mobile                                                                                                                                                                                                                                                                                                                                                                                                                  |
| No hidden Cloud calls                          | partly met  | `guardedFetch` refuses our cloud hosts while Mobile is not in Cloud (`apps/mobile/lib/egressGuard.ts`); `CloudClient::admit` on the CLI; the Web creates a temporary row for a new Local chat (7.1)                                                                                                                                                                                                                                                         |
| No hidden sync                                 | met         | as the sync row of 7.1                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Local files stay local                         | partly met  | as the Local files row of 7.1                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Local chats stay local unless explicitly moved | partly met  | Mobile keeps Local chats in its device store and syncs only the cloud store; the CLI syncs only Managed sessions and moves a Local session only by a reviewed fork (7.4); the Web returns from a Local turn before any save and refuses the BYOK move (7.4), but a new Local chat still creates a temporary `web_conversations` row with the placeholder title and no messages, which the conversation list and the sync pull leave out (7.1 Local storage) |

### 21.2 BYOK Privacy

BYOK must disclose:

| Item                                      | In the code | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider                                  | partly met  | the CLI status bar names the route (`provider_label` in `apps/cli/src/design_system.rs`, drawn in `tui/tui_app.rs`), as does each model switch (`model_switched_notice` in `apps/cli/src/output.rs`); VS Code's header pill shows "Your key" with the provider (`SESSION_IDENTITY_BY_SOURCE` in `apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts`); Desktop AGI Code's session line shows "Your key" and the model but not the provider (`localSessionContext` in `apps/web/features/code/local-code.ts`); on the Web `ProvenanceFooter.tsx` and the handoff dialog; a hosted AGI Code session on the Web run with the person's key: no provider label found                                                                                                                                                                                                                                                                                                                                                                   |
| Model                                     | partly met  | the CLI status bar shows the model beside the route (`tui/tui_app.rs`), as does `model_switched_notice`; VS Code's model pill (`renderModelPill` in `apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts`); Desktop AGI Code's session line (`localModelLabel` in `localSessionContext`); `ProvenanceFooter.tsx` on Web chat; a hosted AGI Code session on the Web run with the person's key shows the agent, and no model label was found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Endpoint class                            | not met     | in the registry, not shown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Native/server tool use                    | not met     | no disclosure found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Retention/training claim or unknown state | partly met  | as 7.2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Cost responsibility                       | partly met  | the CLI's start view says "billed by your provider" beside the trust mode (`tui/tui_app.rs`), and so do the REPL and one-shot turn cost lines and the session summary (`zero_cost_note` in `apps/cli/src/design_system.rs`, `provider_billing_suffix` in `apps/cli/src/output.rs`); VS Code and Desktop AGI Code run that CLI as an app-server whose threads are quiet (`agent.quiet` in `apps/cli/src/app_server/developer_host.rs`), so they never show those lines; VS Code says "Your provider bills these requests" in its account menu's usage list (`apps/extension-vscode/src/core/commandSetup.ts`), which a signed-in Free account does not get; Desktop AGI Code only hides the managed usage meter for a your-key session (`showManagedUsage` in `LocalSessionPanel.tsx`), and no cost statement was found there; `formatPrivacyModeUsageImplication` in `suite-contracts.ts` is shown only by the Web handoff dialog, which refuses BYOK; a hosted AGI Code session on the Web run with the person's key states no cost responsibility |
| Payload preview for high-risk sends       | met         | the CLI's reviewed continuation draft, sent only unchanged (7.4); VS Code and Desktop AGI Code have no crossing to preview, because an app-server turn refuses a model in another trust mode and asks for a new session (`validate_privacy_boundary` in `apps/cli/src/agent/mod.rs`, called before each turn in `apps/cli/src/app_server/developer_host.rs`); the Web BYOK preview (7.4) never sends                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### 21.3 Cloud Safety

Free Cloud is public (D-2026-12-01-01), so these controls no longer gate Free
access: they must keep pace with Free use, and they gate self-serve paid
acquisition (`definition.md`, Launch Lock; `commercial.md`, Managed Credit
Requirements):

| Item                                  | In the code | Where                                                                                          |
| ------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| Usage ledger exists                   | met         | `apps/web/db/neon/0182_managed_usage_microusd_ledger.sql`                                      |
| Provider cost snapshots exist         | met         | provider cost events (`0166`, `0169`, `0180` in `apps/web/db/neon/`)                           |
| Monthly limits exist                  | met         | `packages/contracts/types/src/managed-usage-limits.ts`                                         |
| Abuse and fraud controls exist        | met         | `apps/web/lib/server/risk-signals.ts`; `apps/web/lib/rate-limit.ts`                            |
| Refund/chargeback policy exists       | met         | `apps/web/app/refund-policy/page.tsx`; `apps/web/app/api/stripe-webhook/lib/dispute-events.ts` |
| Retention and deletion controls exist | met         | `apps/web/lib/services/deletion-manifest.ts`                                                   |
| Provider terms are reviewed           | met         | `packages/ai/model-registry/catalog/provider-governance.json` (qualification per transport)    |
| Support/audit workflows exist         | met         | `apps/web/lib/server/support-access-service.ts`; `apps/web/app/api/settings/audit-logs/`       |

### 21.4 Browser And Computer Use

Browser/computer use must treat external content as untrusted.

Required controls:

| Item                                               | In the code | Where                                                                                                                       |
| -------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| Site/app permission prompts                        | met         | `apps/extension/src/features/options/site-permission-policy.ts`; a native yes per screen-control run (`computerUseRuns.ts`) |
| Allowlists/blocklists                              | met         | `site-allowlist.ts`; `userBlocklist.ts`                                                                                     |
| High-impact confirmations                          | met         | agent approval rules on every surface (F086-10)                                                                             |
| No sensitive action without user approval          | met         | as above                                                                                                                    |
| Clear visible state while AGI controls browser/app | met         | `apps/web/features/desktop-host/components/ComputerUseControlBar.tsx`                                                       |
| Logs/audit trail                                   | partly met  | approval history in the extension (`options/approval-history-section.ts`); no computer-use step log a person can open       |
| Manual takeover path                               | met         | `takeOver` and `handBack` in `ComputerUseControlBar.tsx`                                                                    |

## 22. Analytics And Telemetry

AGI needs enough telemetry to improve product quality without violating privacy.

Allowed by default for public Local mode:

| Item                                                                                  | In the code | Where                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Crash/error metadata that does not include prompt/file content, if user policy allows | met         | `scrubErrorPayload` in `packages/platform/observability/src/scrub.ts` keeps only the error name and function names; the user's switch in `PrivacySection.tsx` |
| App version                                                                           | met         | `version` in the CLI crash report (`apps/cli/src/crash_reports.rs`)                                                                                           |
| Device/platform metadata needed for debugging                                         | met         | `os` and `arch` in the same report                                                                                                                            |
| Feature availability state                                                            | not met     | no field found                                                                                                                                                |

Not allowed without consent (two paths were read for every item: error reports, whose
scrubber above drops messages and paths, and Web product analytics, which load only after
consent in `ProductAnalyticsConsentRow.tsx`; telemetry on Mobile, the Desktop shell and the
extensions was not read):

| Item                               | In the code | Where                                                                                      |
| ---------------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| Raw prompts                        | partly met  | kept out of error reports and Web analytics; Mobile, Desktop shell and extensions not read |
| Raw files                          | partly met  | as Raw prompts                                                                             |
| Local file paths                   | partly met  | `scrubErrorPayload` drops paths; Mobile, Desktop shell and extensions not read             |
| Local tool output                  | partly met  | as Raw prompts                                                                             |
| Browser history                    | partly met  | as Raw prompts                                                                             |
| Screenshots                        | partly met  | as Raw prompts                                                                             |
| Generated content from Local chats | partly met  | as Raw prompts                                                                             |

Telemetry settings must be visible under Privacy. Met: crash reports and product
analytics are both switches in `PrivacySection.tsx`.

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

| Area                        | Acceptance criterion                                                                                                                                                                                                                                                             | Source                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Register and sign in        | A new person signs up, passes the age check, and lands on Free with no code or waitlist; sign-out and sign-in again work. On Chrome, the Store build signs in with its Store identity; on the CLI, `agi login` completes.                                                        | D-2026-12-01-01; blocker 35          |
| Core journeys               | A Free turn streams an answer and settles as complete on every Cloud surface; Local or own-key turns do the same on the CLI and VS Code.                                                                                                                                         | `commercial.md` Free On Each Surface |
| Model selection and routing | Auto answers on the everyday class; the picker offers only Free models and shows every other model locked with the plan that unlocks it; a locked pick sends nothing.                                                                                                            | D-2026-12-01-04                      |
| Conversations and history   | A Free conversation survives reload and appears on every Cloud surface; a Chrome conversation that ran wholly in Managed Cloud can be continued on the web.                                                                                                                      | `definition.md` Continuity           |
| Memory and context          | With memory on, a saved fact is recalled in a new chat; with memory off nothing is saved or read.                                                                                                                                                                                | catalog `memory_personalization`     |
| Projects and files          | Up to five projects; an upload is read by the answer and counted against the daily upload count; the sixth project and the count past the limit are refused with the reason.                                                                                                     | E34; D-2026-12-01-05                 |
| Tools and integrations      | Web search runs and counts; released connectors connect and Word, Excel, PowerPoint and PDF files are made; images and Deep Research open Upgrade, a multi-step task runs as chat with the plan notice, and are refused by the server.                                           | D-2026-12-01-05; D-2026-12-07-04     |
| Usage limits                | The usage screen shows Upgrade only (Mobile: the open question in `commercial.md`); at a limit the notice names the reset time and Upgrade is never the only way on; nothing shows plan usage in credits.                                                                        | D-2026-12-02-06; D-2026-12-01-06, 09 |
| Errors                      | A refusal for a plan reason names the plan that includes it in words; a transient failure keeps the draft and offers retry, not Upgrade.                                                                                                                                         | `definition.md` media offers         |
| Security and privacy        | Free data paths stay inside their trust boundary; uploads get the basic checks and no page claims malware scanning; analytics load only after consent; the CLI ships with the never-run fix.                                                                                     | D-2026-12-01-10; E33; E36            |
| Build and release           | The public artifact came from its release pipeline at a recorded commit, and the site's surface status matches what is obtainable.                                                                                                                                               | D-2026-12-01-11; `audit/blockers/`   |
| Cross-surface consistency   | Free gets the same answer to "can I use this" on every surface, and every surface difference is recorded in `audit/ledger/feature-surface-map.json`.                                                                                                                             | AGENTS.md section 3                  |
| Testing and monitoring      | A Free journey runs in CI or on a schedule; an outside monitor watches a public page and the health probe's heartbeat, not `/api/health`, which would keep the database awake (`docs/runbooks/incident-response.md`, External monitoring); a tripped Free stop reaches a person. | D-2026-12-02-08; blockers 31, 32     |
| Documentation               | Help explains Free and its limits on each surface in the leaders' plain style; this section, `commercial.md` and the readiness page agree.                                                                                                                                       | AGENTS.md section 11                 |
| Known limitations           | Every Free limitation a person can hit is either fixed or stated where people look for it, with a register row behind it.                                                                                                                                                        | `audit/registers/known-flaws.md`     |

## 24. Agent Operating Rules

What every agent reads, in which order, and the rules it follows are in `AGENTS.md` (sections 1, 2, 11
and 13). This section keeps only what is specific to product work.

When working from this document, agents must:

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

| Item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Where                                                        | Who settles it                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The serial surface order (Decision 20) against six-surface parity and the six-surface Free launch (section 23.4, `commercial.md`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | sections 1, 2.2                                              | founder (CX-009 in `audit/registers/contradictions.md`)                                                                                                               |
| Whether PR-4 (local inference on desktop without a paid plan) gives the public Desktop a Local chat or means AGI Code only; D-2026-09-15-04 keeps Desktop inference in Managed Cloud today.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | sections 5.1, 12                                             | founder (`knowledge-base/10-requirements/open-product-choices.md`, PR-4 and Desktop)                                                                                  |
| Which persona matters most commercially, and any segment size or demographic; the repository holds no user research.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | section 5                                                    | founder                                                                                                                                                               |
| Whether developers become the strongest audience has no source beyond this document.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | section 5.2                                                  | founder                                                                                                                                                               |
| Cloud developer turns on Free in the CLI and VS Code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | sections 5.2, 13, 15                                         | open question 18                                                                                                                                                      |
| A Free usage screen on a build that sells nothing (Mobile).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | U-USE-003                                                    | open question 14                                                                                                                                                      |
| The Mobile crash-free QA threshold.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | section 10.14                                                | unknown owner                                                                                                                                                         |
| Which legal and policy pages every public page must link to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | W-LEGAL-001                                                  | legal-policy owner                                                                                                                                                    |
| Acceptance criteria for the longer-term Desktop, CLI, Chrome and VS Code scope lists.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | sections 12 to 15                                            | product, as each area is next changed                                                                                                                                 |
| Whether an AGI Code session opens in both the new AGI Code window and the CLI, and what is meant to happen to a thread run by another company's agent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | DT-CODE-002                                                  | a run on one computer in both directions, then product                                                                                                                |
| Whether the provider groups with no code (Mistral, Hugging Face, Replicate, Text Generation Inference, MLX) and Bedrock beyond its catalog record remain targets.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | section 8.3                                                  | product                                                                                                                                                               |
| Whether the named third-party extensions in 16.10 (Desktop commander, App notes, Excel) are requirements or examples.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | section 16.10                                                | product                                                                                                                                                               |
| Whether the Privacy settings Location and Metadata (16.3) stay requirements: the code leaves them out on purpose because no location data is collected (`PrivacySection.tsx`), so a toggle would be a dead control (`AGENTS.md` section 9).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | section 16.3                                                 | product                                                                                                                                                               |
| Whether the AGI Code settings found nowhere (16.8: preview first, automatic and autofix pull requests, authorization tokens) are still wanted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | section 16.8                                                 | product                                                                                                                                                               |
| Whether a Managed CLI, VS Code or Desktop AGI Code session may appear in account history. CLI-SYNC-001 and VS-SYNC-001 say none does, as do `definition.md` (Surface Roles: the CLI has "no automatic sync into app chats"), item 4 of `docs/decisions/README.md`, the Developer Session row of `experience-contract.md` and P2's Must never see (5.2), and DT-CODE-003 keeps developer sessions out of Cloud chat. The CLI pushes every saved Managed session into the account's chat history after each turn (`sync_to_account` in `apps/cli/src/agent/mod.rs`, called from `send_inner` in `agent/chat.rs`); only a session that is not saved, as under `--no-session-persistence`, has no snapshot to push. VS Code's app-server threads run that path, since each adopts a saved session in `start_thread` in `apps/cli/src/app_server/developer_host.rs`, and Desktop AGI Code starts the same app-server (`apps/desktop/electron/runtime/developerSessionService.ts`); the Desktop path was read in the code, not run. The CLI's `/privacy-settings` text says a Managed Cloud chat stays in account history; 7.1, 9.1 and 21.1 describe that code. | CLI-SYNC-001, VS-SYNC-001, DT-CODE-003; sections 5.2, 13, 15 | product (a code-against-requirement conflict for `audit/registers/contradictions.md`; related flaw CLI-TURN-HISTORY-AUTHORITY-01 in `audit/registers/known-flaws.md`) |

## 26. Glossary

Terms are defined in `knowledge-base/00-start/glossary.md`, which gives each word its label in the
interface, its name in code and where it is defined. Two terms are used here in a sense of this
document's own:

- **Persona:** a set of goals and jobs one kind of user brings to the product (section 5), not a
  demographic profile.
- **Native tool:** a tool the model provider runs on its own infrastructure, as opposed to one AGI
  runs on the device, the host or its own servers (section 2.5).

## 27. PRD Maintenance Rule

This PRD should grow as decisions become concrete. Do not split it into many
scattered PRDs unless the current docs map is updated and the compact source of
truth still points to a single read path.

When adding or changing requirements:

1. Update this PRD.
2. Update `docs/product/definition.md` if the compact product lock changes.
3. Update `audit/ledger/feature-surface-map.json` if what a surface offers changes.
4. Update `docs/decisions/README.md` if a conflict is resolved or a
   new lock is created.
5. Write each new functional requirement in the four-part form at the top of
   this document; re-read the personas in section 5 when the plan catalog or
   `commercial.md` changes.
6. Run doc/agent checks.
