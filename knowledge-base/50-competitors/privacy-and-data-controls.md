---
id: "COMP-privacy-and-data-controls"
type: "competitor-trace"
title: "Privacy and data controls"
competitor_evidence_reviewed: "2026-11-22"
gemini_evidence_checked: "2026-12-07"
basis: "official competitor pages (Claude and ChatGPT saved 2026-11-22, Gemini and the added capabilities read 2026-12-07); AGI status from code inspection, re-traced 2026-12-12 where all three leaders have the capability"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Privacy and data controls: competitors to requirements

Privacy and data controls: 29 capabilities compared with Claude, Claude Code, ChatGPT and Codex pages saved 2026-11-22. AGI is ahead on opt-in training switches, voice audio, and recoverable deletion (code reading only). Gaps: locked chats, retention schedule text, CLI and extension controls, HIPAA and zero retention, cloud browser data. No privacy settings were run by a person. One live finding contradicts the recovery claim.

**How the products divide this topic.** Review date for all competitor evidence: 2026-11-22. Claude (support.claude.com): consumer training choice, incognito chat, memory controls, export, account deletion, sessions, voice audio, Enterprise retention, CMEK, US-only inference, Compliance API. Claude Code (code.claude.com) is the separate coding tool: local transcript retention, purge, telemetry opt-outs, sandbox, HIPAA setup. Its consumer data-usage page links it to the chat product: Free, Pro, Max and Ultra choose training at the claude.ai privacy controls and Claude Code follows (cc05:241, cc05:245). ChatGPT (help.openai.com): training toggle, Temporary Chat, Locked chats, Privacy Center, export, deletion, MFA, passkeys, Advanced Account Security, Lockdown Mode, active sessions, residency, EKM. Codex (learn.chatgpt.com) is the separate coding tool: history persistence, Computer History (local, 48-hour events, clearable), approvals; its training preference is set in ChatGPT Data controls (oh08:49, help.openai.com). Many controls are plan-limited: training toggle is Free, Plus, Pro only; retention, residency, CMEK, Compliance API and HIPAA are Enterprise, Edu or Healthcare; export and deletion are not self-serve for Business or Enterprise. Claude MFA, passkeys, Lockdown and locked chats do not appear in the catalogue, so Claude is unknown there, not no. AGI ledger statuses and comparison rows come from code reading; a person has seen only memory (W-12) and sharing (W-14) work on web, and saw chat delete with no recovery (W-13). Desktop public app shows the hosted web app, so its code evidence is the web files. Age policy is 18+ by owner decision, so teen and parental controls are off by decision and not listed. Line numbers in code evidence come from the ledger and comparison files; I opened only PrivacySection.tsx, temporary-chat-policy.ts, config.rs, delete-account and export routes to confirm they exist.

Each capability below is traced: competitor evidence from Claude, ChatGPT and Gemini, AGI requirement, current implementation, gap, acceptance criteria, verification. Claude and ChatGPT behaviour comes from the pages saved 2026-11-22; Gemini behaviour, and every capability marked as added by the study, from official pages read on 2026-12-07. A capability that all three leaders have and AGI lacks or has only in part is marked **All three leaders have this: build now** (see [build-now.md](build-now.md)).

| ID | Capability | Claude | ChatGPT | Gemini | AGI today | Verified | Priority |
|---|---|---|---|---|---|---|---|
| [CAP-privacy-and-data-controls-01](#cap-privacy-and-data-controls-01) | Training opt-out for personal content | yes | yes | yes | built | code inspected only |  |
| [CAP-privacy-and-data-controls-02](#cap-privacy-and-data-controls-02) | Training exceptions: feedback, safety flags and trusted programs | yes | yes | yes | partly built | not verified | All three leaders have this: build now |
| [CAP-privacy-and-data-controls-03](#cap-privacy-and-data-controls-03) | Business and workspace data not trained on by default | yes | yes | yes | partly built | not verified | All three leaders have this: build now |
| [CAP-privacy-and-data-controls-04](#cap-privacy-and-data-controls-04) | Retention periods stated and honoured | partly | yes | yes | partly built | not verified |  |
| [CAP-privacy-and-data-controls-05](#cap-privacy-and-data-controls-05) | Admin-set retention period | yes | yes | yes | built | not verified |  |
| [CAP-privacy-and-data-controls-06](#cap-privacy-and-data-controls-06) | Zero data retention and health-data agreements | yes | yes | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-07](#cap-privacy-and-data-controls-07) | Temporary or incognito chat | yes | yes | yes | partly built | not verified | All three leaders have this: build now |
| [CAP-privacy-and-data-controls-08](#cap-privacy-and-data-controls-08) | Temporary chat: personalization choice and save | partly | yes | no | partly built | not verified |  |
| [CAP-privacy-and-data-controls-09](#cap-privacy-and-data-controls-09) | Memory controls: view, edit, delete, pause, reset, per-chat off | yes | yes | yes | built | seen working by a person |  |
| [CAP-privacy-and-data-controls-10](#cap-privacy-and-data-controls-10) | Sensitive topics and never-remembered data | yes | partly | unknown | partly built | not verified |  |
| [CAP-privacy-and-data-controls-11](#cap-privacy-and-data-controls-11) | Delete chats: single, bulk, all | yes | yes | yes | built | seen failing by a person |  |
| [CAP-privacy-and-data-controls-12](#cap-privacy-and-data-controls-12) | Recoverable deletion (Recently deleted) | unknown | partly | unknown | partly built | seen failing by a person |  |
| [CAP-privacy-and-data-controls-13](#cap-privacy-and-data-controls-13) | Export your data | yes | yes | yes | built | not verified |  |
| [CAP-privacy-and-data-controls-14](#cap-privacy-and-data-controls-14) | Workspace and member export controls | yes | yes | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-15](#cap-privacy-and-data-controls-15) | Delete account | yes | yes | yes | partly built | not verified | All three leaders have this: build now |
| [CAP-privacy-and-data-controls-16](#cap-privacy-and-data-controls-16) | Privacy rights requests and personal-data removal | partly | yes | yes | partly built | not verified |  |
| [CAP-privacy-and-data-controls-17](#cap-privacy-and-data-controls-17) | Privacy Center hub | partly | yes | yes | partly built | not verified |  |
| [CAP-privacy-and-data-controls-18](#cap-privacy-and-data-controls-18) | Voice and dictation audio handling | yes | yes | yes | partly built | not verified | All three leaders have this: build now |
| [CAP-privacy-and-data-controls-19](#cap-privacy-and-data-controls-19) | Shared links: manage, revoke, search-engine privacy | yes | partly | partly | built | seen working by a person |  |
| [CAP-privacy-and-data-controls-20](#cap-privacy-and-data-controls-20) | Locked chats behind a PIN or device check | unknown | yes | unknown | not built | not verified |  |
| [CAP-privacy-and-data-controls-21](#cap-privacy-and-data-controls-21) | Active sessions and sign out everywhere | yes | yes | yes | built | not verified |  |
| [CAP-privacy-and-data-controls-22](#cap-privacy-and-data-controls-22) | Multi-factor sign-in, passkeys and recovery | unknown | yes | yes | partly built | not verified |  |
| [CAP-privacy-and-data-controls-23](#cap-privacy-and-data-controls-23) | Advanced account security mode | unknown | yes | yes | built | not verified |  |
| [CAP-privacy-and-data-controls-24](#cap-privacy-and-data-controls-24) | Security activity log and sign-in alerts | unknown | yes | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-25](#cap-privacy-and-data-controls-25) | Lockdown mode | unknown | yes | unknown | built | not verified |  |
| [CAP-privacy-and-data-controls-26](#cap-privacy-and-data-controls-26) | Connected app data sharing and approvals | yes | yes | partly | built | not verified |  |
| [CAP-privacy-and-data-controls-27](#cap-privacy-and-data-controls-27) | Execution boundary disclosure and Local-to-Cloud crossing | no | unknown | unknown | partly built | not verified |  |
| [CAP-privacy-and-data-controls-28](#cap-privacy-and-data-controls-28) | Local data controls: clear, keep local, no history | yes | yes | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-29](#cap-privacy-and-data-controls-29) | Diagnostics and telemetry opt-outs | yes | partly | unknown | partly built | not verified |  |
| [CAP-privacy-and-data-controls-30](#cap-privacy-and-data-controls-30) | Data residency | yes | yes | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-31](#cap-privacy-and-data-controls-31) | Customer-managed encryption keys | yes | yes | unknown | partly built | not verified |  |
| [CAP-privacy-and-data-controls-32](#cap-privacy-and-data-controls-32) | Admin audit log and compliance export | yes | yes | yes | partly built | not verified | All three leaders have this: build now |
| [CAP-privacy-and-data-controls-33](#cap-privacy-and-data-controls-33) | Browser and computer agent data handling | yes | yes | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-34](#cap-privacy-and-data-controls-34) | Secret and payment-data protection | yes | partly | partly | partly built | not verified |  |
| [CAP-privacy-and-data-controls-35](#cap-privacy-and-data-controls-35) | Auto-delete period for saved activity | unknown | unknown | yes | unknown | not traced |  |
| [CAP-privacy-and-data-controls-36](#cap-privacy-and-data-controls-36) | History off switch with brief retention | unknown | unknown | yes | unknown | not traced |  |
| [CAP-privacy-and-data-controls-37](#cap-privacy-and-data-controls-37) | Human review disclosure with three-year retention | unknown | unknown | yes | unknown | not traced |  |

## CAP-privacy-and-data-controls-01 Training opt-out for personal content

A setting that lets a person stop their chats being used to improve the provider's models, with the default and exceptions stated.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude (and Claude Code under consumer accounts): yes**
  - [https://support.claude.com/en/articles/8325621-i-would-like-to-input-sensitive-data-into-my-chats-with-claude-who-can-view-my-conversations](https://support.claude.com/en/articles/8325621-i-would-like-to-input-sensitive-data-into-my-chats-with-claude-who-can-view-my-conversations): When chats help improve Claude the data is de-linked from user ID and filtered; incognito chats are never used; safety-flagged chats may still be used; setting can be changed any time. [2026-11-22] Plans: Free, Pro, Max, Ultra. Apps: web.
  - [https://code.claude.com/docs/en/data-usage.md](https://code.claude.com/docs/en/data-usage.md): Free, Pro, Max and Ultra accounts choose whether data, including Claude Code, trains future models; Team, Enterprise and API are not trained on unless the customer opts in. [2026-11-22] Plans: Free, Pro, Max, Ultra. Apps: cli, desktop.
- **ChatGPT (Codex follows the same switch): yes**
  - [https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance](https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance): Free, Plus and Pro content may train models unless Improve the model for everyone is turned off in Data controls or Do not train on my content is chosen in the Privacy Portal; covers ChatGPT and Codex; Business, Enterprise, Edu and API not used by default. [2026-11-22] Plans: Free, Plus, Pro. Apps: web, ios, android.
  - [https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt): Toggle is on by default for personal workspaces; turning it off keeps history; parent or workspace controls may lock it. [2026-11-22] Plans: Free, Plus, Pro. Apps: web, ios, android.
- **Gemini web app (gemini.google.com) and mobile apps (IMG_1365 shows the Keep activity switch on the phone app): yes**
  - [https://support.google.com/gemini/answer/13278892](https://support.google.com/gemini/answer/13278892) (checked 2026-12-07): The Chat content setting under Gemini History decides whether chats and uploads train Google's generative AI models; it is on by default for users 18 and over and can be turned off at any time. Plans: All personal accounts 18 and over; no plan restriction stated.
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): With training off, future chats are not used for training unless the person sends feedback; Google still uses chats to respond and for safety. Plans: All personal accounts.

**AGI status as of 2026-12-12: built.** Basis: re-traced against main on 2026-12-12.

Missing: Nothing trains on content today, so the switch has no consumer by design. Wording lawyer review is open. No switch in CLI, Chrome or VS Code.

Entry point: Settings > Privacy > Help improve models Size of the work: small.

- web: built: 'Use my chats' and 'Use my voice' switches, default off, saved per account, read through one fail-closed reader
- mobile: built: trainingPreferences.ts
- desktop: shows hosted web app
- cli: states policy only (claude_parity.rs:464), no switch
- chrome: not checked
- vscode: not checked

- Code (re-traced 2026-12-12): `apps/web/features/settings/sections/PrivacySection.tsx:56-90`; `apps/web/lib/server/model-improvement-consent.ts:1-40`; `scripts/check-model-improvement-eligibility.mjs:9-14`; `apps/mobile/src/features/settings/cloud-privacy/trainingPreferences.ts`; `apps/cli/src/claude_parity.rs:464`

**AGI requirement** (stated requirement; source: docs/decisions/2026-11-13-founder-decisions.md D-2026-11-13-03; docs/product/definition.md privacy settings list). Every app with an account has a plainly worded content-for-model-improvement choice, off until the user turns it on, readable by any future use, and a missing or unreadable choice counts as no. Separate from the switch that limits which outside providers a chat may reach.

**With different models, providers and the one subscription.** Choice is per account, not per model or provider, and applies equally on any plan. The provider limiting switch is separate. In Local mode nothing leaves the device, so the switch has no effect and the app should say so. A lawyer review of wording is open.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile have both switches (off by default). CLI prints privacy mode only (CP276 partial). VS Code and Chrome: no choice found in the ledger. Nothing uses customer content today. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.18, S85.12
- Comparison list ids: CP276, M181; rows without an id: Help improve the models with your chats (web)
- Code: `apps/web/features/settings/sections/PrivacySection.tsx:54-80`; `apps/web/lib/server/side-call-training-policy.ts:31`; apps/mobile/src/features/settings/cloud-privacy/TrainingPreferenceGroup.tsx (not found) (not found); `apps/cli/src/claude_parity.rs:443-456`

**Gap.** No reader of the choice exists because nothing trains yet; CLI, VS Code and Chrome have no switch; lawyer review of wording open; note the 'Only use models that do not train' switch is easy to confuse with it.

**Acceptance criteria**

1. On a new account both Use my chats and Use my voice are off on web, desktop and mobile.
2. Turning a switch on, reloading and signing in on a second app shows it on there too.
3. If the preference read fails, the app shows it as off and says it could not load.
4. CLI and extensions either show the same choice or state that they follow the account choice.

**Verification: code inspected only.** Defaults confirmed in PrivacySection.tsx; no scorecard row or defect row covers it.

## CAP-privacy-and-data-controls-02 Training exceptions: feedback, safety flags and trusted programs

Documented cases where content may still be used after a person opts out.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/8325621-i-would-like-to-input-sensitive-data-into-my-chats-with-claude-who-can-view-my-conversations](https://support.claude.com/en/articles/8325621-i-would-like-to-input-sensitive-data-into-my-chats-with-claude-who-can-view-my-conversations): Chats flagged by safety classifiers may still be used for trust and safety models and research, even with the setting off. [2026-11-22] Plans: Free, Pro, Max, Ultra. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt): Thumbs feedback can send the whole conversation for training even after opt-out; Trusted Access sessions may use content despite opt-out. [2026-11-22] Plans: Free, Plus, Pro (feedback exception not for Business, Enterprise, Edu). Apps: web.
- **Gemini web app: yes**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Feedback submitted while History is off can use the last 24 hours of related chats, a sample is read by human reviewers and kept up to three years even after deletion, and chats are still used for safety. Plans: All personal accounts.

**All three leaders have this: build now.** AGI is partly built as of 2026-12-12.

**AGI status as of 2026-12-12: partly built.** Basis: re-traced against main on 2026-12-12.

Missing: No text says whether feedback or safety-flagged content is ever used for training, and the user has no list of feedback they sent.

Entry point: /privacy page (policy text only) Size of the work: small.

- web: privacy page lists feedback retention and who reads feedback and abuse reports; no sentence on training use of feedback or flagged chats
- mobile: not checked
- desktop: shows hosted web app
- cli: not checked
- chrome: not checked
- vscode: not checked

- Code (re-traced 2026-12-12): `apps/web/app/privacy/page.tsx:848-862`; `apps/web/app/privacy/page.tsx:1358-1370`; `apps/web/app/data-use/page.tsx:18-40`

**AGI requirement** (inferred; source: competitor parity). Any case where content is kept or used despite a switch (feedback, safety review, abuse handling) is named next to the switch, and feedback with a conversation attached asks first.

**With different models, providers and the one subscription.** Applies to every route. Provider-side exceptions must come from verified provider metadata or show provider policy unknown. In Local mode there is no feedback upload unless the user sends one.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Privacy copy says nothing is used today. No list of feedback sent (W309 missing). Safety-review exceptions not stated in the pane. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.13
- Comparison list ids: W309
- Code: `apps/web/features/settings/sections/PrivacySection.tsx:70-90`

**Gap.** No exceptions text and no feedback record; ledger marks feedback-data choice not applicable.

**Acceptance criteria**

1. Privacy pane states what is kept for safety or abuse review.
2. Sending thumbs feedback shows whether the conversation is attached and asks before sending it.
3. The user can see feedback they sent.

**Verification: not verified.** Comparison row W309 is code search only.

## CAP-privacy-and-data-controls-03 Business and workspace data not trained on by default

Commercial and workspace plans are excluded from training unless the customer opts in.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/9267385-does-anthropic-act-as-a-data-processor-or-controller](https://support.claude.com/en/articles/9267385-does-anthropic-act-as-a-data-processor-or-controller): For Team and Enterprise the customer controls membership and export; Anthropic processes data and does not train on it unless the customer joins the Development Partner Program. [2026-11-22] Plans: Team, Enterprise. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8542115-chatgpt-business-general-faq](https://help.openai.com/en/articles/8542115-chatgpt-business-general-faq): Business data is not used for training. [2026-11-22] Plans: Business. Apps: web.
  - [https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance](https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance): Business, Enterprise, Edu and API data is not used by default. [2026-11-22] Plans: Business, Enterprise, Edu. Apps: web.
- **Gemini app in Google Workspace (work and school accounts): yes**
  - [https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): Workspace chats and uploaded files are not read by human reviewers or used to train generative models without the customer's permission. Plans: Qualifying Workspace editions.

**All three leaders have this: build now.** AGI is partly built as of 2026-12-12.

**AGI status as of 2026-12-12: partly built.** Basis: re-traced against main on 2026-12-12.

Missing: No workspace-specific default that keeps Team and Enterprise content off provider-trained models, and the wording is not published for business plans.

Entry point: Workspace settings > Policy (admin) Size of the work: medium.

- web: workspace policy has a 'Zero data retention only' switch (admin opt-in); /data-use says no AGI-owned training for anyone; no workspace-specific default or text
- mobile: not checked
- desktop: shows hosted web app
- cli: not checked
- chrome: not checked
- vscode: not checked

- Code (re-traced 2026-12-12): `apps/web/features/settings/sections/WorkspacePolicySection.tsx:664-676`; `apps/web/lib/server/provider-training-opt-out.ts:13-60`; `audit/registers/capability-gaps.csv:92 (CAP-091, Open)`; `apps/web/app/data-use/page.tsx:22-24`

**AGI requirement** (inferred; source: competitor parity). Workspace content is never used for model improvement, and the workspace admin can see that.

**With different models, providers and the one subscription.** Must hold on every provider route; providers whose terms allow training are excluded from workspace routing (already a rule in docs/decisions/2026-09-15-founder-decisions.md, data_collection deny).

**Current implementation, as this trace read it on 2026-11-24: unknown.** Workspace provider rules exist; whether the in-app text states no training for workspaces was not established. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: WP231
- Code: `apps/web/features/settings/sections/WorkspacePolicySection.tsx:664-670`

**Gap.** Not established.

**Acceptance criteria**

1. Workspace policy page states workspace content is not used for model improvement.
2. A workspace chat never routes to a provider that may train.

**Verification: not verified.** No scorecard coverage.

## CAP-privacy-and-data-controls-04 Retention periods stated and honoured

The product states how long chats, files and deleted content are kept, including safety copies.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude Code (consumer data page); Claude (Enterprise): partly**
  - [https://code.claude.com/docs/en/data-usage.md](https://code.claude.com/docs/en/data-usage.md): Consumer accounts: 5 years if model improvement is allowed, 30 days if not; commercial 30 days or zero retention for qualified Enterprise; changeable in claude.ai privacy controls. [2026-11-22] Plans: Free, Pro, Max, Ultra, Team, Enterprise. Apps: cli, web.
  - [https://support.claude.com/en/articles/9796617-can-you-delete-data-that-i-sent-via-team-and-enterprise-plans](https://support.claude.com/en/articles/9796617-can-you-delete-data-that-i-sent-via-team-and-enterprise-plans): Deleting chats removes them from visible history while backend retention rules still apply. [2026-11-22] Plans: Team, Enterprise. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8983778-chat-and-file-retention-in-chatgpt](https://help.openai.com/en/articles/8983778-chat-and-file-retention-in-chatgpt): Chats stay until deleted or workspace policy removes them; deletion purges within 30 days; temporary chats may be kept 30 days for safety; Library files persist separately. [2026-11-22] Plans: all. Apps: web, ios, android.
- **Gemini web app: yes**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): States 18-month default auto-delete (3, 36 months or never selectable), about two months for temporary and History-off chats, up to three years for human-reviewed chats; remote browser and code-run data are not removed by deleting history. Plans: All personal accounts.
  - [https://blog.google/products-and-platforms/products/gemini/temporary-chats-privacy-controls/](https://blog.google/products-and-platforms/products/gemini/temporary-chats-privacy-controls/) (checked 2026-12-07): The August 2025 launch post said temporary chats were kept up to 72 hours, which differs from the two months on the 2 Dec 2026 Privacy Hub. Plans: All personal accounts.
  - [https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): For Workspace accounts with chat history off, new chats are kept up to 72 hours (page header dated 6 Oct 2026). Plans: Workspace.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 4.4 (Is this stored locally, synced, or provider-retained? Can I delete it?) and 7.4 (retention disclosure)). Each data type (chat, file, memory, voice, deleted item, safety copy) shows its retention period and where it is stored (device, AGI cloud, named provider).

**With different models, providers and the one subscription.** Provider retention is shown from verified metadata or as provider policy unknown. Local chats are on-device only and have no server period. Same disclosure on every plan.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Per-feature processing location listed on all six apps; purge schedule for deleted chats not stated in the pane (WP228 partial). CLI has no transcript retention setting (C461, C491 missing). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.08, S41.20
- Comparison list ids: C461, C491, WP228
- Code: `apps/web/features/settings/sections/DeletedChatsSection.tsx`; `apps/web/features/settings/sections/PrivacySection.tsx:526-545`

**Gap.** Purge schedule text missing; CLI cannot age out local sessions.

**Acceptance criteria**

1. Deleted chats page states the day count before permanent removal and a test chat is gone after that.
2. Each processing-location row names where the data lives and for how long.
3. CLI has a retention setting that removes older local sessions.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-05 Admin-set retention period

Workspace owners choose how long content is kept before permanent deletion.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/10440198-configure-custom-data-retention-controls-for-enterprise-plans](https://support.claude.com/en/articles/10440198-configure-custom-data-retention-controls-for-enterprise-plans): Owners set a period (minimum 30 days), default indefinite; project retention overrides chat; expired data permanently deleted; changes written to audit logs. [2026-11-22] Plans: Enterprise. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt): Managed workspaces have org retention, memory and compliance settings. [2026-11-22] Plans: Business, Enterprise. Apps: web.
- **Gemini app in Google Workspace: yes**
  - [https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): Admins set retention of prompts and responses up to 36 months and choose whether conversations are saved and the auto-delete period (3, 18 or 36 months, default 18). Plans: Qualifying Workspace editions.

**AGI status as of 2026-11-24: built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 5 (Data retention, Export/delete controls, Audit trails for team users)). Workspace admins set a retention period per data domain, enforced and logged.

**With different models, providers and the one subscription.** Applies regardless of model; provider-held copies need provider terms that match. Gated by workspace plan under the one subscription system.

**Current implementation, as this trace read it on 2026-11-24: built.** Web workspace console sets retention days per data domain. Other apps not applicable. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: none matched; rows without an id: Custom data retention period for workspaces (web)
- Code: `apps/web/features/workspace-console/components/WorkspaceDomainRetention.tsx:5`

**Gap.** none known

**Acceptance criteria**

1. Admin sets 30 days; a seeded older chat is purged and the purge is in the audit log.
2. A non-admin cannot change the period.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-06 Zero data retention and health-data agreements

Configurations or contracts for regulated customers: no retention, business associate agreement, features switched off when configured.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude; Claude Code: yes**
  - [https://support.claude.com/en/articles/13296973-hipaa-ready-enterprise-plans](https://support.claude.com/en/articles/13296973-hipaa-ready-enterprise-plans): HIPAA-ready Enterprise plan with BAA and feature coverage tiers. [2026-11-22] Plans: Enterprise. Apps: web.
  - [https://code.claude.com/docs/en/hipaa-setup.md](https://code.claude.com/docs/en/hipaa-setup.md): Under HIPAA, WebFetch, cloud sessions, Remote Control, feedback and artifact publishing are off. [2026-11-22] Plans: Enterprise. Apps: cli.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001069-hipaa-eligible-products-and-functionality](https://help.openai.com/en/articles/20001069-hipaa-eligible-products-and-functionality): HIPAA-eligible products and covered features; some features not covered by BAA are off by default. [2026-11-22] Plans: Healthcare, Enterprise. Apps: web.
- **Gemini app and Gemini Notebook in Google Workspace: partly**
  - [https://knowledge.workspace.google.com/admin/generative-ai/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/generative-ai/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): Gemini can support HIPAA workloads and Gemini is added to Google's HIPAA documentation, but Gemini Notebook and Gemini in Chrome are outside the BAA and no zero-data-retention option is described (app history retention is admin-set up to 36 months). Plans: Qualifying Google Workspace editions.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (inferred; source: competitor parity). Workspaces can require zero-retention providers; HIPAA claims are made only if a BAA is actually signed.

**With different models, providers and the one subscription.** Routing filters out providers without zero-retention terms; unsupported features are hidden, not degraded. Local mode is unaffected. Needs owner decision on regulated-market scope.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web admins can require zero-retention providers; individuals cannot. No HIPAA offering; trust and privacy pages say no BAA signed. CLI has no ZDR or HIPAA mode. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: C425, D125, W298, WP231
- Code: `apps/web/features/settings/sections/WorkspacePolicySection.tsx:664-670`; `apps/web/app/privacy/page.tsx:1576`; `apps/web/app/trust/page.tsx:103-107`

**Gap.** No HIPAA path; no individual zero-retention switch; none on CLI.

**Acceptance criteria**

1. With the policy on, a chat never routes to a provider without zero-retention terms.
2. Pages do not claim HIPAA support while no BAA exists.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-07 Temporary or incognito chat

A chat not saved to history, search or memory and not used for training.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/12260368-use-incognito-chats](https://support.claude.com/en/articles/12260368-use-incognito-chats): Ghost icon starts a chat not saved to history, memory, training or recap; cannot be converted or reopened; kept 30 days by default and visible in Team and Enterprise exports and the Compliance API. [2026-11-22] Plans: all. Apps: web, desktop, ios, android.
  - [https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context): Incognito chat excluded from search and memory. [2026-11-22] Plans: all. Apps: web, desktop, ios, android.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt](https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt): Not saved to history, not used for model improvement while temporary, no memories created; a copy may be kept up to 30 days for safety; Enterprise Compliance API can read temporary chats. [2026-11-22] Plans: all; Compliance API Enterprise. Apps: web, ios, android.
  - [https://help.openai.com/en/articles/9295248-temporary-chats-on-the-chatgpt-macos-app](https://help.openai.com/en/articles/9295248-temporary-chats-on-the-chatgpt-macos-app): macOS app has a Temporary Chat toggle with a banner. [2026-11-22] Apps: desktop.
- **Gemini web app and mobile app (temporary chat started from the main chat list on mobile): yes**
  - [https://support.google.com/gemini/answer/13275745](https://support.google.com/gemini/answer/13275745) (checked 2026-12-07): Signed-in personal accounts click Temporary chat next to New chat; these chats stay out of Gemini Activity and recent chats and cannot use Gems, history-dependent connected apps, personalization or feedback; not available in Gemini in Chrome or Messages. Plans: All personal accounts (work and school accounts not supported per this page).
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Temporary chats are not used to train models and are kept about two months for service and safety. Plans: All personal accounts.
  - [https://knowledge.workspace.google.com/admin/generative-ai/gemini-app/enable-temporary-chats-in-gemini-app](https://knowledge.workspace.google.com/admin/generative-ai/gemini-app/enable-temporary-chats-in-gemini-app) (checked 2026-12-07): Workspace admins have an Allow temporary chats switch, which conflicts with the consumer page saying work accounts are unsupported. Plans: Workspace.

**All three leaders have this: build now.** AGI is partly built as of 2026-12-12.

**AGI status as of 2026-12-12: partly built.** Basis: re-traced against main on 2026-12-12.

Missing: Same as CAP-settings-24: no temporary chat in the CLI or VS Code.

Entry point: Web composer plus menu; Chrome; mobile Size of the work: small.

- web: built
- mobile: built
- desktop: shows hosted web app
- cli: none found
- chrome: built
- vscode: none found

- Code (re-traced 2026-12-12): `apps/web/lib/temporary-chat-policy.ts:13-50`; `apps/web/app/api/cron/purge-temporary-chats/route.ts`; `apps/extension/src/side_panel.ts:9887`; `apps/mobile/src/features/chat/components/TemporaryChatToggle.tsx`; `audit/registers/capability-gaps.csv:92 (CAP-091 covers temporary chat no-training enforcement)`

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 6.2 (Temporary/private chat in universal chat concepts); docs/product/experience-contract.md (temporary chats neither read nor write memory)). Every chat surface offers temporary or private chat, shows a banner, says exactly what is kept, and writes nothing to history, search, memory or Library.

**With different models, providers and the one subscription.** Works on any model or provider; the explanation must also name any provider-side copy. Chats with an on-device model are already temporary and not saved in a project. Quota is counted the same.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile done. CLI, VS Code, Chrome missing. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.01, S41.02, S41.03, S41.05, S41.08, S85.16
- Comparison list ids: none matched; rows without an id: Temporary or incognito chat (web); Temporary or incognito chat (mobile)
- Code: `apps/web/lib/temporary-chat-policy.ts:1-70`; `apps/web/features/settings/sections/PrivacySection.tsx:695-725`; `apps/mobile/app/(app)/(tabs)/chat.tsx:1178`

**Gap.** No temporary mode in CLI, VS Code or Chrome.

**Acceptance criteria**

1. Start a temporary chat: banner visible; message absent from history and search after reload.
2. No memory read or written from it.
3. Attached files absent from Library.
4. Ending it asks first and discards everything.

**Verification: not verified.** No scorecard or defect row covers temporary chat.

## CAP-privacy-and-data-controls-08 Temporary chat: personalization choice and save

Choose at start whether a temporary chat uses memory and instructions, and optionally keep it.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: partly**
  - [https://support.claude.com/en/articles/12260368-use-incognito-chats](https://support.claude.com/en/articles/12260368-use-incognito-chats): Incognito cannot be converted or reopened; profile preferences still apply; ghost icon absent in projects. [2026-11-22] Plans: all. Apps: web, desktop, ios, android.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/7039943-how-openai-handles-data-in-consumer-services](https://help.openai.com/en/articles/7039943-how-openai-handles-data-in-consumer-services): Choice of personalized or not is made before starting; saving a temporary chat turns it into a regular chat that follows account settings. [2026-11-22] Apps: web, ios, android.
- **Gemini web app: no**
  - [https://support.google.com/gemini/answer/13275745](https://support.google.com/gemini/answer/13275745) (checked 2026-12-07): A temporary chat cannot use personalized responses or saved information and is lost when the person leaves it; no choice at start and no keep option is described. Plans: All personal accounts.

**AGI status as of 2026-12-07: partly built.** Basis: deep code read 2026-12-07 on code of 2026-12-04, re-checked for change on main. Web: partly built.

**AGI requirement** (stated requirement; source: ledger S41.04, S41.06, S41.10, S41.11 (area brief 041)). A person can choose whether a temporary chat reads memory and instructions, and can keep it, with a review of what will be kept.

**With different models, providers and the one subscription.** Independent of model. Keeping a chat that used an on-device model must not upload it without the Local-to-Cloud consent steps.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web and desktop done; mobile lacks save and review (S41.10, S41.11 missing). CLI, VS Code, Chrome missing. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.04, S41.06, S41.10, S41.11
- Comparison list ids: none matched; rows without an id: Temporary chat: choose personalized or not (web); Save a temporary chat as a regular chat (web)
- Code: `apps/web/features/chat/pages/WebChatPage.tsx:905-925`; `apps/web/features/chat/pages/WebChatPage.tsx:7366-7374`

**Gap.** Mobile cannot save a temporary chat; end-confirmation says nothing can be restored, so save must come before ending.

**Acceptance criteria**

1. Unpersonalized temporary chat ignores saved memory.
2. Turning temporary off keeps the messages in history.
3. Mobile offers the same save path or states it cannot.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-09 Memory controls: view, edit, delete, pause, reset, per-chat off

Control over what the assistant remembers, including turning memory off for one chat.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context): Pause keeps memory but stops use; Reset permanently deletes all memories; view, edit and delete topics; memory off per chat; export and import (experimental). [2026-11-22] Plans: Free, Pro, Max, Ultra. Apps: web, desktop, ios, android.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8590148-memory-in-chatgpt](https://help.openai.com/en/articles/8590148-memory-in-chatgpt): Memory controls in Settings, Personalization; memory summary; Sources shown under replies; project-only memory. [2026-11-22] Apps: web, ios, android.
- **Gemini web app: yes**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Memory can be turned on or off, its summary can be viewed, edited and deleted in settings or asked about in chat, task memories are manageable, and a temporary chat keeps content out of memory. Plans: Consumer accounts 18 and over in available regions.
  - [https://blog.google/products-and-platforms/products/gemini/temporary-chats-privacy-controls/](https://blog.google/products-and-platforms/products/gemini/temporary-chats-privacy-controls/) (checked 2026-12-07): The Personal context setting for past chats launched on by default and can be turned off any time (Aug 2025). Plans: Consumer accounts 18+, select countries at launch.

**AGI status as of 2026-11-24: built.** Basis: record of 2026-11-24 (seen working by a person).

**AGI requirement** (stated requirement; source: docs/product/experience-contract.md (each memory entry needs scope, provenance, update time, user controls, deletion, export, incognito exclusion)). Memory is inspectable and editable by topic, with provenance, delete, export, pause and incognito exclusion.

**With different models, providers and the one subscription.** Memory belongs to the account, not a model, so a model switch keeps it. Local memory stays on device. Extraction calls to a provider follow the provider-training switch.

**Current implementation, as this trace read it on 2026-11-24: built.** Saved memory done on all six apps; project memory preferences web and desktop only; import memory web, desktop, mobile, CLI. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.16, S85.05, S85.06, S85.07, S85.22
- Comparison list ids: none matched; rows without an id: Memory preferences in Privacy (web)
- Code: `apps/mobile/app/(app)/settings/memory.tsx:98`; `apps/cli/src/cloud/personalization.rs:274`; `apps/web/features/settings/sections/PrivacySection.tsx:845`

**Gap.** Web Memory switch shown as on while greyed when persistent memory is off (cosmetic defect seen).

**Acceptance criteria**

1. Add, edit and delete a memory; the next chat uses the change.
2. Turn memory off: asking to remember gives a clear message and saves nothing.
3. Each entry shows its source.

**Verification: seen working by a person.** scorecards/web.csv W-12 Free pass (memory off by default, add and delete persisted); subscribed partial because chat failed on a lapsed plan; defect row W-12 cosmetic on greyed switch.

## CAP-privacy-and-data-controls-10 Sensitive topics and never-remembered data

Rules that keep health, finance, ID numbers and similar content out of memory unless the person opts in.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context): Health, politics, religion not saved by default (opt-in setting); government ID numbers, criminal history, financial account numbers and immigration status are never saved. [2026-11-22] Apps: web, desktop, ios, android.
- **ChatGPT: partly**
  - [https://help.openai.com/en/articles/20001036-health-in-chatgpt](https://help.openai.com/en/articles/20001036-health-in-chatgpt): Health data not used for training or ads, extra encryption, disconnect deletes synced data within 30 days. [2026-11-22] Plans: Free, Go, Plus, Pro. Apps: web, ios, android, desktop.
  - [https://help.openai.com/en/articles/12429613-customer-responsibilities-in-safeguarding-financial-data](https://help.openai.com/en/articles/12429613-customer-responsibilities-in-safeguarding-financial-data): Cardholder data must not be placed in conversations or files. [2026-11-22] Apps: web.
- **Gemini web app: unknown**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): The hub says Memory may use sensitive information the person provided and has no dedicated section on sensitive categories; no rule keeping health or ID data out of memory is stated. Plans: All personal accounts.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/experience-contract.md (sensitive categories require explicit controls); docs/product/definition.md (sensitive topics explicit)). Sensitive categories need explicit controls; a fixed list is never remembered; bank and health reads stay out of memory.

**With different models, providers and the one subscription.** Enforced in the AGI memory layer before any provider call, so it holds for every model. Local memory uses the same rules.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web: bank and health reads never saved; user never-remember list; no fixed system list. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: WP235; rows without an id: Linked bank accounts: disconnect and keep out of memory (web)
- Code: `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:539`

**Gap.** No fixed never-remember classes; no sensitive-topics opt-in found.

**Acceptance criteria**

1. Telling the assistant a government ID number and asking it to remember saves nothing.
2. Sensitive-topic opt-in off by default; turning it off removes saved items.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-11 Delete chats: single, bulk, all

Remove one chat, many, or every chat, with a confirmation that names the consequence.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/8230524-delete-or-rename-a-conversation](https://support.claude.com/en/articles/8230524-delete-or-rename-a-conversation): Bulk delete on web with Select and Select all; long-press on iOS; multi-delete on Android. [2026-11-22] Plans: Free, Pro, Max, Ultra. Apps: web, ios, android.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8809935-deleting-and-archiving-chats-in-chatgpt](https://help.openai.com/en/articles/8809935-deleting-and-archiving-chats-in-chatgpt): Data controls offers Archive all and Delete all chats including project chats; delete all cannot be undone. [2026-11-22] Apps: web, ios, android.
  - [https://help.openai.com/en/articles/7039943-how-openai-handles-data-in-consumer-services](https://help.openai.com/en/articles/7039943-how-openai-handles-data-in-consumer-services): Cleared chats leave systems within 30 days except what must be kept for security or legal reasons. [2026-11-22] Apps: all.
- **Gemini web app and Gemini History at myactivity.google.com: yes**
  - [https://support.google.com/gemini/answer/13278892](https://support.google.com/gemini/answer/13278892) (checked 2026-12-07): History can be deleted for all time, the last hour or day, a custom range, a day or one item; a recent chat can be deleted from its menu (web); deleting a Live chat also deletes its audio and screen shares. Plans: All personal accounts (work accounts cannot delete when admin controls history).
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): Each chat in the Recent list has More then Delete on the web; bulk select is not described. Plans: All personal accounts.

**AGI status as of 2026-12-12: built.** Basis: re-traced against main on 2026-12-12.

Entry point: Sidebar chat menu > Delete; Settings > Privacy > Delete all / Recently deleted Size of the work: small.

- web: built: sidebar delete says it moves to Recently deleted for 30 days with Undo; bulk and delete-all with the same copy; Recently deleted page restores
- mobile: not checked
- desktop: shows hosted web app
- cli: not checked
- chrome: not checked
- vscode: not checked

- Code (re-traced 2026-12-12): `apps/web/shared/components/layout/sidebar-session-actions.ts:99-104`; `apps/web/features/settings/components/BulkConversationControls.tsx:50-59`; `apps/web/features/settings/sections/DeletedChatsSection.tsx`; `git c6e0e2f4dd (2026-11-28: delete names recently deleted)`

**AGI requirement** (stated requirement; source: AGENTS.md section 9 (chat moved to Recently deleted; permanent removal only from explicit user action naming what is lost); ledger S85.18). A user can delete one chat, a selection or all chats; copy states truthfully whether it can be restored; an agent never destroys data without a prior copy in Recently deleted.

**With different models, providers and the one subscription.** Deletion also reaches provider-side copies where AGI controls them and says where it cannot. On-device chats delete locally.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Delete-all done on web, desktop, mobile; CLI and Chrome missing. Per-chat sidebar delete on web was seen to be unrecoverable. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.17, S85.18
- Comparison list ids: none matched; rows without an id: Archive all chats and delete all chats (web)
- Code: `apps/web/features/settings/components/BulkConversationControls.tsx:95-130`; `apps/web/features/settings/sections/PrivacySection.tsx:303`

**Gap.** Defect W-13 (Free and subscribed): sidebar Delete says it cannot be undone and shows no Recently deleted or undo, which conflicts with code-read claim of recovery.

**Acceptance criteria**

1. Delete one chat from the sidebar: it appears in Recently deleted and can be restored, or the dialog says it cannot.
2. Delete all asks first and names the consequence.
3. CLI offers delete of all sessions.

**Verification: seen failing by a person.** 6-defects/web-problems-seen-in-browser.csv rows W-13 free and subscribed (minor, unclear): delete dialog says cannot be undone, no Recently deleted. Scorecard W-13 notes delete confirm worked and chat left list and search.

## CAP-privacy-and-data-controls-12 Recoverable deletion (Recently deleted)

Deleted items sit in a recovery area before permanent removal.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: unknown**
  - [https://support.claude.com/en/articles/16923645-get-started-with-claude-docs](https://support.claude.com/en/articles/16923645-get-started-with-claude-docs): Deleting a doc has no trash and removes access for everyone it was shared with. Catalogue shows no chat trash. [2026-11-22] Apps: web.
- **ChatGPT: partly**
  - [https://help.openai.com/en/articles/20001052-using-library-to-manage-files-in-chatgpt](https://help.openai.com/en/articles/20001052-using-library-to-manage-files-in-chatgpt): Library files have Recently deleted restore with permanent removal within 30 days; chat delete does not restore. [2026-11-22] Apps: web.
- **Gemini web app: unknown**
  - [https://support.google.com/gemini/answer/13278892](https://support.google.com/gemini/answer/13278892) (checked 2026-12-07): Says removal starts immediately from the product and Google systems and describes no recovery area or undo; absence is not an explicit statement of no. Plans: All personal accounts.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (seen failing by a person).

**AGI requirement** (stated requirement; source: AGENTS.md section 9). Anything an agent or user removes goes to Recently deleted first for chats and the OS Trash for files; permanent removal only from an explicit action that names what is lost.

**With different models, providers and the one subscription.** Independent of model. Recovery window counts against storage not the subscription meter.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web Recently deleted exists for bulk and archive paths; purge schedule not stated. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.17
- Comparison list ids: WP228; rows without an id: Recently deleted chats (recover) (web)
- Code: `apps/web/features/settings/sections/DeletedChatsSection.tsx`; `apps/web/features/settings/sections/PrivacySection.tsx:671`

**Gap.** Sidebar delete path unrecoverable (W-13); no stated window.

**Acceptance criteria**

1. Every delete path ends in Recently deleted, restorable.
2. The window length is shown.
3. After the window the item is gone and the page says so.

**Verification: seen failing by a person.** defect rows W-13 as above.

## CAP-privacy-and-data-controls-13 Export your data

Download a copy of chats and account data.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/9450526-export-your-claude-data](https://support.claude.com/en/articles/9450526-export-your-claude-data): Chats, account data and shared voice recordings, emailed link valid 24 hours, not from mobile apps, no original uploaded files, cannot import into another account. [2026-11-22] Plans: Free, Pro, Max, Ultra. Apps: web, desktop.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data): Request in Data controls on web, iOS, Android; link by email valid 24 hours; ZIP with local viewer and JSON; one request at a time; not for Business, Enterprise, Healthcare. [2026-11-22] Plans: Free, Go, Plus, Pro, Edu. Apps: web, ios, android.
- **Gemini web app data via Google Takeout: yes**
  - [https://support.google.com/gemini/answer/16920332](https://support.google.com/gemini/answer/16920332) (checked 2026-12-07): Takeout exports Gems (Gemini box) and chats, media and uploads (My Activity, Gemini Apps) as zip or tgz by email link (valid 7 days), Drive or other clouds, once or on a schedule. Plans: All personal accounts.

**AGI status as of 2026-12-12: built.** Basis: re-traced against main on 2026-12-12.

Missing: Chrome has no export. Archive custody, snapshot revocation and downloads by device sign-ins are repaired in code (2026-12-29), not deployed, and not run against a real object store.

Entry point: Settings > Privacy > Export data Size of the work: small.

- web: built: DataExportRow, async archive with signed link, completeness ledger and personal-data coverage test
- mobile: built: services/cloudDataExport.ts
- desktop: shows hosted web app
- cli: built: cloud/data_export.rs
- chrome: none
- vscode: none

- Code (re-traced 2026-12-12): `apps/web/features/settings/components/DataExportRow.tsx:203`; `apps/web/app/api/user/export/route.ts:2709-2725`; `apps/web/app/api/user/export/__tests__/export-covers-personal-data.test.ts`; `apps/cli/src/cloud/data_export.rs:52`; `apps/mobile/services/cloudDataExport.ts:28`; `audit/registers/known-flaws.md:119,127,716`

**AGI requirement** (stated requirement; source: docs/product/experience-contract.md test W21). Export covers the maintained data inventory across permitted workspaces, files retrievable, failed sections fail or show incomplete, no foreign data or credentials.

**With different models, providers and the one subscription.** Export content includes model and provider labels per message, not provider secrets. Local-only data is exported from the device. Available on every plan.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile, CLI done; Chrome missing; VS Code not listed. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.20, S88.16
- Comparison list ids: none matched; rows without an id: Export your data (web)
- Code: `apps/web/features/settings/components/DataExportRow.tsx:205`; `apps/cli/src/cloud/data_export.rs:52`; `apps/mobile/services/cloudDataExport.ts:28`; `apps/web/app/api/user/export/route.ts:133`

**Gap.** Chrome has no export; completeness against inventory not verified.

**Acceptance criteria**

1. Export a seeded account; the archive opens and has chats, memory and files.
2. A file reference in the archive downloads the stored bytes.
3. A forced section failure shows incomplete with retry.

**Verification: not verified.** No scorecard row.

## CAP-privacy-and-data-controls-14 Workspace and member export controls

Owners export organization data; owners decide whether members may export their own.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/13346720-export-your-organization-s-data](https://support.claude.com/en/articles/13346720-export-your-organization-s-data): Primary Owners export conversation and user data; link expires in 24 hours; owners can allow members to export their own data. [2026-11-22] Plans: Team, Enterprise. Apps: web, desktop.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8798634-managing-data-sharing-and-privacy-in-chatgpt-business](https://help.openai.com/en/articles/8798634-managing-data-sharing-and-privacy-in-chatgpt-business): Business data export by owner only. [2026-11-22] Plans: Business. Apps: web.
- **Gemini Apps privacy hub for members; Workspace admin console for organisations: partly**
  - [https://support.google.com/gemini/answer/13594961](https://support.google.com/gemini/answer/13594961) (checked 2026-12-07): A person can export their Gemini Apps data through Google Takeout, but the hub describes no organisation export or owner switch over member exports. Plans: Personal accounts.
  - [https://knowledge.workspace.google.com/admin/generative-ai/gemini-app](https://knowledge.workspace.google.com/admin/generative-ai/gemini-app) (checked 2026-12-07): The admin overview lists no conversation export setting. Plans: Workspace editions.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 5 (Admin controls, Export/delete controls, Audit trails)). Workspace owner can export workspace data and switch member self-export on or off, with audit entries.

**With different models, providers and the one subscription.** Role-based, not model-based; tied to workspace plan.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web: owner records export under legal hold; no member-export toggle. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: WP224, WP225, WP238
- Code: `packages/contracts/types/src/enterprise/permissions.ts:27-43`; `apps/web/app/api/user/export/route.ts:133`

**Gap.** No toggle.

**Acceptance criteria**

1. Owner turns member export off: member export is refused with a reason.
2. Owner export is logged.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-15 Delete account

Permanent removal of the account and data, with plan and recovery consequences named.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/9028421-delete-your-claude-account](https://support.claude.com/en/articles/9028421-delete-your-claude-account): Irreversible on web, iOS and Android; loses chats, projects and credits; paid plans cancel first. [2026-11-22] Apps: web, ios, android.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/6378407-deleting-your-chatgpt-account](https://help.openai.com/en/articles/6378407-deleting-your-chatgpt-account): Permanent; data removed within 30 days; not reactivatable; unavailable self-serve for Business, Enterprise, Edu, Healthcare; Privacy Portal if you cannot sign in. [2026-11-22] Plans: Free, Go, Plus, Pro. Apps: web, ios, android.
- **Google Account (the identity Gemini signs in with): yes**
  - [https://support.google.com/accounts/answer/32046](https://support.google.com/accounts/answer/32046) (checked 2026-12-07): Deleting a Google Account removes its data and access to its services and to subscriptions and purchases made with it, and it may be recoverable for a limited time; Gemini data is not named and no window or email reuse rule is given. Plans: All personal accounts.

**All three leaders have this: build now.** AGI is partly built as of 2026-12-12.

**AGI status as of 2026-12-12: partly built.** Basis: re-traced against main on 2026-12-12.

Missing: Deletion works, but full purge is not accepted: nine open High rows say erasure leaves cleanup, backup and provider-deletion paths unproven.

Entry point: Settings > Account > Delete account Size of the work: large.

- web: built with 24-hour pending state
- mobile: built
- desktop: shows hosted web app
- cli: none
- chrome: none
- vscode: none

- Code (re-traced 2026-12-12): `apps/web/features/settings/sections/AccountSection.tsx:385-402`; `apps/web/app/api/user/delete-account/route.ts:405-430`; `audit/registers/known-flaws.md:118-126 (WEB-WORKSPACE-ERASURE-LOCKDOWN-01, WEB-ACCOUNT-KNOWLEDGE-BACKUP-ERASURE-01, WEB-ACCOUNT-IDENTITY-ERASURE-CLASSIFICATION-01 and others)`

**AGI requirement** (stated requirement; source: docs/product/experience-contract.md test W21; AGENTS.md section 9). Account deletion names what is lost, shows status, offers cancel before it runs, and purges database, objects and identity records; partial failure never reports complete.

**With different models, providers and the one subscription.** Billing cancels per the one subscription system before deletion; provider copies follow provider terms and are named.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile done (24-hour pending state with cancel); CLI and Chrome missing. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.26
- Comparison list ids: none matched; rows without an id: Delete your account (web); Delete account from Settings (web)
- Code: `apps/web/features/settings/sections/AccountSection.tsx:385-466`; `apps/web/app/api/user/delete-account/route.ts:416`; `apps/mobile/src/features/settings/cloud-account/index.tsx:370`

**Gap.** No deletion in CLI or Chrome; purge completeness not verified.

**Acceptance criteria**

1. Start deletion: pending status with deadline shown; cancel restores the account.
2. After the deadline the account, chats and files are gone.
3. Billing lookup failure stops deletion with a message.

**Verification: not verified.** No scorecard row; owner approval needed for a live deletion test.

## CAP-privacy-and-data-controls-16 Privacy rights requests and personal-data removal

A route to ask for access, correction, erasure, objection or removal of personal data from outputs.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: partly**
  - [https://support.claude.com/en/articles/10035659-where-can-i-learn-more-about-anthropic-s-privacy-practices](https://support.claude.com/en/articles/10035659-where-can-i-learn-more-about-anthropic-s-privacy-practices): Points users to a Privacy Center for privacy practices. [2026-11-22] Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001057-right-to-be-forgotten-and-personal-data-removal-from-chatgpt](https://help.openai.com/en/articles/20001057-right-to-be-forgotten-and-personal-data-removal-from-chatgpt): Anyone, with or without an account, can request removal of personal data from responses via the Privacy Portal; case-by-case review. [2026-11-22] Apps: web.
  - [https://help.openai.com/en/articles/7842364-how-chatgpt-and-our-foundation-models-are-developed](https://help.openai.com/en/articles/7842364-how-chatgpt-and-our-foundation-models-are-developed): Objection and rights requests via Privacy Portal. [2026-11-22] Apps: web.
- **Gemini web app and Privacy Hub: yes**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): People can object to processing or ask for corrections through a Help Center request form or Report legal issue in the app, and removal requests can be made under policy or law. Plans: All personal accounts.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: ledger S88.16). Users can file access, correction and erasure requests and see status.

**With different models, providers and the one subscription.** Requests also cover provider-held copies where AGI is the controller; name where it is not.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile done; CLI missing. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S88.16, S88.27
- Comparison list ids: WP242; rows without an id: Privacy requests: access, correct or erase data (web)
- Code: `apps/web/app/privacy/requests/page.tsx:133`; `apps/mobile/src/features/settings/cloud-privacy/index.tsx:170`

**Gap.** No removal-from-outputs request for non-users; state-by-state disclosures partial.

**Acceptance criteria**

1. Submit an erasure request and see its status.
2. A signed-out visitor can reach the request form.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-17 Privacy Center hub

One place that explains privacy options and links to the real settings.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: partly**
  - [https://support.claude.com/en/articles/10035659-where-can-i-learn-more-about-anthropic-s-privacy-practices](https://support.claude.com/en/articles/10035659-where-can-i-learn-more-about-anthropic-s-privacy-practices): A Privacy Center is referenced; its in-app form is not described. [2026-11-22] Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001488-privacy-center-in-chatgpt](https://help.openai.com/en/articles/20001488-privacy-center-in-chatgpt): Hub opened from Help or Settings covering memory and ads, temporary and locked chats, apps, MFA, model improvement, export or delete; does not change settings itself. [2026-11-22] Plans: Free, Go, Plus, Pro, Business (rolling out). Apps: web, ios, android, desktop.
- **Gemini Apps Privacy Hub (help site): yes**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): One hub holds the Privacy Notice, an FAQ by topic and links to Manage and delete history, Gemini History and feedback; notice last updated 16 Nov 2026, FAQ 2 Dec 2026. Plans: All.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/experience-contract.md (Privacy is a destination); docs/product/definition.md (first-class Privacy Center)). Privacy is one destination covering memory, history, connected accounts, retention, export, deletion, temporary work and account switching.

**With different models, providers and the one subscription.** Lists provider routes and the Local, BYOK and Cloud label per feature; same on every plan.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Settings Privacy carries controls and explanations; no separate hub page. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.19, S41.20
- Comparison list ids: WP226
- Code: `apps/web/features/settings/sections/PrivacySection.tsx:423-548`

**Gap.** No hub page; CLI and VS Code reach privacy through commands.

**Acceptance criteria**

1. Every item in the contract list is reachable from Privacy in two clicks on web and mobile.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-18 Voice and dictation audio handling

What happens to audio after transcription and whether recordings may be shared for training.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/17644704-share-your-voice-recordings-with-anthropic](https://support.claude.com/en/articles/17644704-share-your-voice-recordings-with-anthropic): Audio deleted after transcription by default; opt-in sharing on mobile; shared recordings kept 30 days, deletable, included in export. [2026-11-22] Plans: Free, Pro, Max, Ultra (not Team, Enterprise, ZDR). Apps: ios, android.
  - [https://support.claude.com/en/articles/11101966-use-voice-mode](https://support.claude.com/en/articles/11101966-use-voice-mode): Recordings discarded after transcription; transcript kept. [2026-11-22] Apps: web, desktop, ios, android.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001274-chatgpt-voice](https://help.openai.com/en/articles/20001274-chatgpt-voice): Live and advanced audio and video clips kept 30 days with transcript; standard audio deleted after transcription; opt-in sharing for training. [2026-11-22] Plans: Free, Plus, Pro. Apps: web, ios, android.
  - [https://help.openai.com/en/articles/12168547-voice-dictation-faq](https://help.openai.com/en/articles/12168547-voice-dictation-faq): Turning the toggle off stops sharing dictation and voice audio. [2026-11-22] Apps: all.
- **Gemini web and mobile apps (IMG_1365 shows the audio improvement switch): yes**
  - [https://support.google.com/gemini/answer/13278892](https://support.google.com/gemini/answer/13278892) (checked 2026-12-07): The setting for audio and Gemini Live videos and screenshares in training is off by default and can be changed under Gemini History. Plans: All personal accounts.
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Live audio, transcripts and attachments are saved to History when it is on; videos and screenshares are not used by default. Plans: All personal accounts.

**All three leaders have this: build now.** AGI is partly built as of 2026-12-12.

**AGI status as of 2026-12-12: partly built.** Basis: re-traced against main on 2026-12-12.

Missing: The product does not state how long the speech provider keeps audio, and there is no audio-history screen (none is needed because no audio is stored).

Entry point: /privacy page; mobile voice onboarding sheet Size of the work: small.

- web: privacy page says audio is not stored and names OpenAI as the speech provider; provider retention is not stated
- mobile: built: VoiceOnboardingSheet names the destination (line 70)
- desktop: shows hosted web app
- cli: not checked
- chrome: not checked
- vscode: not checked

- Code (re-traced 2026-12-12): `apps/web/app/privacy/page.tsx:260-280`; `apps/web/features/settings/sections/PrivacySection.tsx:80-92`; `apps/mobile/src/features/voice/components/VoiceOnboardingSheet.tsx:70`

**AGI requirement** (stated requirement; source: docs/decisions/2026-11-13-founder-decisions.md D-2026-11-13-03 (voice switch off until turned on)). Audio is not kept after transcription; any sharing is opt-in, separately controlled, deletable.

**With different models, providers and the one subscription.** On-device dictation never leaves the device; hosted voice routes to a named speech provider whose retention is shown or marked unknown.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web: audio never stored, Use my voice off by default. Mobile has a switch but no delete-shared button or per-chat ask (MP95); ledger marks voice retention n/a. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.12, S85.15
- Comparison list ids: M181, MP95; rows without an id: Voice audio is not kept, transcript is (web); Share voice recordings for training (opt-in) (web)
- Code: `apps/web/app/privacy/page.tsx:248-262`; `apps/web/features/settings/sections/PrivacySection.tsx:80-92`

**Gap.** No stated provider retention for hosted speech; mobile lacks consent sheet and delete.

**Acceptance criteria**

1. After a voice turn only the transcript exists.
2. Voice switch off by default; on-device dictation makes no network call.

**Verification: not verified.** Voice scorecard W-10 blocked or partial on test-machine microphone; privacy not examined.

## CAP-privacy-and-data-controls-19 Shared links: manage, revoke, search-engine privacy

List shared chats, revoke them, and keep shared pages unindexed and unguessable.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/10593882-share-and-unshare-chats](https://support.claude.com/en/articles/10593882-share-and-unshare-chats): Settings, Privacy, Shared chats lists each link with Unshare; Team and Enterprise share only inside the org. [2026-11-22] Plans: all. Apps: web.
  - [https://support.claude.com/en/articles/16762437-public-links-for-shared-chats](https://support.claude.com/en/articles/16762437-public-links-for-shared-chats): Shared pages ask search engines not to index and use long random links. [2026-11-22] Apps: web.
- **ChatGPT: partly**
  - [https://help.openai.com/en/articles/7925741-sharing-conversations-and-scheduled-tasks-in-chatgpt](https://help.openai.com/en/articles/7925741-sharing-conversations-and-scheduled-tasks-in-chatgpt): Enterprise: shared-link metadata appears in exports; Compliance API covers tasks. [2026-11-22] Plans: Enterprise. Apps: web.
- **Gemini web app: partly**
  - [https://support.google.com/gemini/answer/13743730](https://support.google.com/gemini/answer/13743730) (checked 2026-12-07): Settings then Your public links lists links with Delete public link or Delete all links; the link omits the sharer's name and goes dead if any part of the chat is deleted; search-engine indexing is not mentioned. Plans: All personal accounts (work accounts depend on admin).

**AGI status as of 2026-11-24: built.** Basis: record of 2026-11-24 (seen working by a person).

**AGI requirement** (stated requirement; source: docs/product/experience-contract.md test W10). Users list and revoke shared links; shares are snapshots, noindex, unguessable, and revocation stops access.

**With different models, providers and the one subscription.** Share excludes attached files and tool payloads. A Local chat cannot be shared without the Local-to-Cloud steps.

**Current implementation, as this trace read it on 2026-11-24: built.** Web, desktop, mobile, CLI done; VS Code and Chrome missing. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.19
- Comparison list ids: none matched; rows without an id: Manage shared chats and artifacts (web); Shared links are noindex and unguessable (web)
- Code: `apps/web/features/settings/sections/SharedLinksSection.tsx:82`; `apps/web/app/share/[token]/page.tsx:85-96`

**Gap.** Defect: shared page showed markdown as literal text (W-14 cosmetic).

**Acceptance criteria**

1. Share, open signed out, see only that chat; revoke and the link stops.
2. Shared page is noindex.

**Verification: seen working by a person.** scorecards/web.csv W-14 free: share, stranger view and revoke worked; defect row W-14 markdown shown literally.

## CAP-privacy-and-data-controls-20 Locked chats behind a PIN or device check

Hide chosen chats from history and search until unlocked.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: unknown**
  - [https://support.claude.com/en/articles/12260368-use-incognito-chats](https://support.claude.com/en/articles/12260368-use-incognito-chats): Catalogue shows incognito only; no locked-chat feature found. [2026-11-22]
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001411-using-locked-chats-in-chatgpt](https://help.openai.com/en/articles/20001411-using-locked-chats-in-chatgpt): Locked chats sit in Projects, hidden from history, pins and search, opened with a 4-digit account PIN or device unlock; not encryption; retention and training unchanged; relock on idle. [2026-11-22] Plans: Free, Go, Plus, Pro, Business, Enterprise, Edu. Apps: web, desktop, ios, android.
- **Gemini web and mobile apps: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): The chat-management page lists pin, rename, delete and branch but no locked or PIN-protected chats. Plans: n/a.

**AGI status as of 2026-12-07: not built.** Basis: deep code read 2026-12-07 on code of 2026-12-04, re-checked for change on main. Web: not built.

**AGI requirement** (proposed; source: competitor parity (one competitor)). Offer a per-chat lock only if the owner chooses to match; if built it must state that it is not encryption.

**With different models, providers and the one subscription.** Lock is local UI; locked chats still obey the same retention and routing.

**Current implementation, as this trace read it on 2026-11-24: not built.** No locked chats on web or mobile; mobile locks the whole app with the device. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: M175, M179, W300, W305
- Code: `apps/mobile/src/features/settings/safety-security/index.tsx:25`

**Gap.** Not built; owner decision needed.

**Acceptance criteria**

1. If built: locked chat absent from search until PIN or device check; relocks on idle.

**Verification: not verified.** Comparison rows are search-only.

## CAP-privacy-and-data-controls-21 Active sessions and sign out everywhere

See signed-in devices and end one or all sessions.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude (Claude Code tokens included): yes**
  - [https://support.claude.com/en/articles/13124001-managing-your-active-sessions](https://support.claude.com/en/articles/13124001-managing-your-active-sessions): Active sessions list with location, last active, per-session terminate. [2026-11-22] Apps: web.
  - [https://support.claude.com/en/articles/10310342-how-do-i-log-out-of-all-active-sessions](https://support.claude.com/en/articles/10310342-how-do-i-log-out-of-all-active-sessions): Log Out signs out every browser, mobile, desktop app, Claude Code and tools; API keys unaffected; not offered in mobile apps. [2026-11-22] Apps: web, desktop, cli, chrome.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001257-managing-active-sessions-in-chatgpt](https://help.openai.com/en/articles/20001257-managing-active-sessions-in-chatgpt): Security settings list sessions; log out one or all (up to 30 minutes); excludes third-party apps and Codex CLI. [2026-11-22] Plans: all. Apps: web, ios, android.
- **Google Account (Security page): yes**
  - [https://support.google.com/accounts/answer/3067630](https://support.google.com/accounts/answer/3067630) (checked 2026-12-07): Security then Manage all devices lists devices signed in now or in recent weeks with last activity and approximate place, and each can be signed out remotely. Plans: All personal accounts.

**AGI status as of 2026-12-12: built.** Basis: re-traced against main on 2026-12-12.

Entry point: Settings > Account > Security (Log out everywhere); Settings > Account (sessions, linked devices) Size of the work: small.

- web: built: sessions list, per-session sign-out, Log out everywhere (step-up, also revokes device refresh credentials), Linked devices panel lists desktop, cli, vscode, chrome, mobile with revoke
- mobile: built: account-security/index.tsx
- desktop: shows hosted web app
- cli: registers as a device (cloud/devices.rs)
- chrome: registers a heartbeat as a device
- vscode: registers a heartbeat as a device

- Code (re-traced 2026-12-12): `apps/web/app/api/settings/sessions/route.ts:246-275`; `apps/web/features/settings/sections/SecuritySection.tsx:163`; `apps/web/features/settings/components/LinkedDevicesPanel.tsx:336`; `packages/contracts/cloud-contracts/src/device-registry.ts:25`; `apps/extension/src/features/cloud-bridge/deviceHeartbeat.ts:27`; `apps/extension-vscode/src/features/device-registry/deviceHeartbeat.ts:29`

**AGI requirement** (stated requirement; source: docs/product/definition.md (logout all devices, active sessions, device, location, created, updated)). Account settings list sessions with device, location, created, last active, and sign out one or all, including CLI, extension and API credentials.

**With different models, providers and the one subscription.** Account-level; independent of model or plan.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile done; CLI and VS Code have no session list; sign out all missing on CLI, VS Code, Chrome. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S86.06, S86.07, S86.09, S86.10
- Comparison list ids: none matched; rows without an id: Active sessions list with sign-out per session (web); Active sessions list and log out of all devices (web)
- Code: `apps/web/features/settings/sections/AccountSection.tsx:530`; `apps/web/app/api/settings/sessions/route.ts:183`; `apps/mobile/src/features/settings/account-security/index.tsx:501`

**Gap.** CLI, VS Code and Chrome credentials not shown or revocable from one list.

**Acceptance criteria**

1. Log out of all devices ends web, mobile and CLI sessions within a stated time.
2. Revoking one session logs only that device out.

**Verification: not verified.** No scorecard row.

## CAP-privacy-and-data-controls-22 Multi-factor sign-in, passkeys and recovery

A second factor, passkeys and recovery codes for the account.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: unknown**
  - [https://support.claude.com/en/articles/12684923-microsoft-365-connector-security-guide](https://support.claude.com/en/articles/12684923-microsoft-365-connector-security-guide): Catalogue mentions MFA only for the Microsoft connector; no Claude account MFA page found. [2026-11-22]
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/7967234-managing-multi-factor-authentication-mfa](https://help.openai.com/en/articles/7967234-managing-multi-factor-authentication-mfa): MFA by authenticator, push, SMS or WhatsApp, or passkey; admins cannot enforce MFA for workspace. [2026-11-22] Apps: web.
  - [https://help.openai.com/en/articles/20001039-passkeys-to-secure-your-openai-account](https://help.openai.com/en/articles/20001039-passkeys-to-secure-your-openai-account): Add passkeys including hardware keys; acts as MFA under SSO. [2026-11-22] Apps: web.
- **Google Account: yes**
  - [https://support.google.com/accounts/answer/185839](https://support.google.com/accounts/answer/185839) (checked 2026-12-07): 2-Step Verification supports Google prompts, passkeys, hardware keys, authenticator apps, SMS or voice codes and 8-digit backup codes; creating a passkey makes sign-in passkey-first by default. Plans: All personal accounts.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: ledger S86.03-S86.05; docs/product/definition.md account settings). Account holders can add a second factor, passkeys and recovery codes; workspace admins can require MFA.

**With different models, providers and the one subscription.** Account-level only.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web, desktop, mobile: MFA and recovery codes done; passkeys not on mobile; admin MFA requirement exists. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S86.03, S86.04, S86.05
- Comparison list ids: WP12; rows without an id: Add and manage passkeys (web); Admin-required MFA and IP allow list (web)
- Code: `apps/web/features/settings/components/Settings/PasskeysPanel.tsx:46`; `apps/web/app/api/settings/2fa/backup-codes/route.ts:42`; `apps/mobile/src/features/settings/account-security/TwoFactorSection.tsx:102`

**Gap.** Passkeys missing on mobile; passkey sign-in on login depends on a provider setting (WP12 partial).

**Acceptance criteria**

1. Enable MFA, sign out, sign in with the code.
2. Use a recovery code once.
3. Add and remove a passkey.

**Verification: not verified.** Scorecards cover sign-in basics only.

## CAP-privacy-and-data-controls-23 Advanced account security mode

Hardened mode: passkeys or keys only, recovery keys, no password or email codes.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: unknown**
  - [https://support.claude.com/en/articles/10310342-how-do-i-log-out-of-all-active-sessions](https://support.claude.com/en/articles/10310342-how-do-i-log-out-of-all-active-sessions): Not found in catalogue for Claude. [2026-11-22]
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001221-advanced-account-security](https://help.openai.com/en/articles/20001221-advanced-account-security): Passkey-only sign-in with recovery keys; conversations not used for training while enrolled; can be disabled; not for managed accounts. [2026-11-22] Plans: Free, Go, Plus, Pro. Apps: web.
- **Google Account Advanced Protection Program (page does not mention Gemini): yes**
  - [https://support.google.com/accounts/answer/7539956](https://support.google.com/accounts/answer/7539956) (checked 2026-12-07): Free program requiring a passkey or security key, blocking app passwords and unverified third-party access, with slower identity-checked recovery. Plans: Personal accounts; Workspace if admin enables.

**AGI status as of 2026-11-24: built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (inferred; source: competitor parity; ledger S86.26). Offer a hardened account mode with an undo window.

**With different models, providers and the one subscription.** Account-level.

**Current implementation, as this trace read it on 2026-11-24: built.** Panel on web, emails 48-hour undo link; ledger done on all six apps. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S86.26
- Comparison list ids: none matched; rows without an id: Advanced Account Security (passkeys and keys only, recovery keys) (web)
- Code: `apps/web/features/account-security/components/AdvancedAccountSecurityPanel.tsx:182`; `apps/web/lib/server/account-security/undo.ts:18`

**Gap.** none known

**Acceptance criteria**

1. Turn on; password sign-in refused; undo link restores it.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-24 Security activity log and sign-in alerts

A history of sign-ins and account changes, with alerts on unusual activity.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: unknown**
  - [https://support.claude.com/en/articles/13124001-managing-your-active-sessions](https://support.claude.com/en/articles/13124001-managing-your-active-sessions): Only the active sessions list is documented in the catalogue. [2026-11-22] Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/8304786-keeping-your-openai-account-secure](https://help.openai.com/en/articles/8304786-keeping-your-openai-account-secure): Security history of sign-ins, sign-outs, password and MFA changes. [2026-11-22] Apps: web.
  - [https://help.openai.com/en/articles/10471992-why-am-i-receiving-a-suspicious-activity-alert](https://help.openai.com/en/articles/10471992-why-am-i-receiving-a-suspicious-activity-alert): Suspicious Activity Alerts exist. [2026-11-22] Apps: web.
- **Google Account: partly**
  - [https://support.google.com/accounts/answer/3067630](https://support.google.com/accounts/answer/3067630) (checked 2026-12-07): The devices list shows last activity and place and advises securing the account on unfamiliar activity, but the page does not describe a sign-in history log or alerts. Plans: All personal accounts.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: ledger S86.11). Show a filterable security log and notify on new sign-in, password or MFA change.

**With different models, providers and the one subscription.** Account-level.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web and desktop done; no in-product alert banner; CLI, VS Code, Chrome missing. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S86.11
- Comparison list ids: WP241; rows without an id: Security history of sign-ins and account changes (web)
- Code: `apps/web/features/settings/components/AuditLogPanel.tsx:44-152`; `apps/web/lib/services/account-activity-notifications.ts:48`

**Gap.** No in-product alert.

**Acceptance criteria**

1. A new sign-in emails the owner and appears in the log.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-25 Lockdown mode

A switch that cuts outbound access (web, connectors, code execution) to reduce data leaving.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: unknown**
  - [https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely](https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely): No account-level lockdown page found; Chrome page lists classifiers and approval modes. [2026-11-22] Apps: chrome.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20001061-lockdown-mode](https://help.openai.com/en/articles/20001061-lockdown-mode): Cached-only browsing, agent and deep research off, no file downloads for analysis; Codex network access unaffected. [2026-11-22] Plans: Free, Go, Plus, Pro, Business, Enterprise, Edu. Apps: web.
- **Gemini web app: unknown**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): No switch that cuts web, connector or code access appears in the hub; only the option to turn History off or disconnect apps. Plans: n/a.

**AGI status as of 2026-11-24: built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (proposed; source: competitor parity (one competitor)). A lockdown switch that blocks connector tools, web search and code execution.

**With different models, providers and the one subscription.** Must apply to every provider route and tell the user which features are off; Local mode already offline.

**Current implementation, as this trace read it on 2026-11-24: built.** Web and mobile have the switch. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S86.26
- Comparison list ids: none matched; rows without an id: Lockdown mode (web); Lockdown mode (mobile)
- Code: `apps/web/features/settings/components/LockdownModePanel.tsx:62-90`; `apps/mobile/src/features/settings/account-security/index.tsx:828`

**Gap.** Not on desktop, CLI or extensions per comparison files reviewed.

**Acceptance criteria**

1. With it on, a prompt asking to search the web is refused with a reason.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-26 Connected app data sharing and approvals

Disclosure of what apps and connectors receive, and prompts before sensitive actions.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/10166901-use-google-workspace-connectors](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors): Access limited to the account's permissions; retrieved data stored with the chat and deleted with it; not used for training. [2026-11-22] Apps: web, desktop.
  - [https://support.claude.com/en/articles/15183774-connect-to-microsoft-365](https://support.claude.com/en/articles/15183774-connect-to-microsoft-365): Asks before sending or changing; Always allow per tool. [2026-11-22] Plans: Free through Enterprise. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt](https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt): Enabled apps can see conversation and Memory context plus IP, device, language, approximate location; business app data not trained on. [2026-11-22] Apps: web.
  - [https://help.openai.com/en/articles/20001495-managing-app-permissions-in-chatgpt](https://help.openai.com/en/articles/20001495-managing-app-permissions-in-chatgpt): Financial transactions always need provider confirmation. [2026-11-22] Apps: web.
- **Gemini web app (Connected Apps): partly**
  - [https://support.google.com/gemini/answer/13695044](https://support.google.com/gemini/answer/13695044) (checked 2026-12-07): Gemini does not use personal content in Google services without permission and apps are connected or disconnected in Customize then Connectors; the page does not state a confirmation before acting. Plans: Availability by region, language and device; plan not stated.
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Disconnecting an app does not delete History data and Google does not monitor custom third-party apps or MCP servers. Plans: All personal accounts.

**AGI status as of 2026-11-24: built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 4.4 (Will a third party receive this file or prompt?)). Before a connector or provider receives content, say what it receives; approval prompts for sending, paying or deleting; temporary chats ignore saved Always allow.

**With different models, providers and the one subscription.** Applies on every route. Connector actions are not Local-mode actions.

**Current implementation, as this trace read it on 2026-11-24: built.** Web: processing lists providers, named-provider switches, always-allow card. Mobile apps-with-access partial; payments or signing approvals partial (MP90). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.20, S86.12, S86.13, S86.23
- Comparison list ids: MP90, MP92; rows without an id: Information shared with apps (web); Connector actions ask first with Always allow rules (web)
- Code: `apps/web/features/chat/components/approvals/ToolApprovalCard.tsx:34`; `apps/web/app/agent-permissions/page.tsx:47-51`

**Gap.** Mobile lacks a privacy row for apps with access; no approvals for payments or signatures.

**Acceptance criteria**

1. Always allow is ignored in temporary chat.
2. Connector approval card names connector and tool.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-27 Execution boundary disclosure and Local-to-Cloud crossing

Showing, per feature and message, whether data stays on the device, goes to AGI cloud, or goes to a named provider, and asking before it crosses.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude Code (nearest): no**
  - [https://code.claude.com/docs/en/data-usage.md](https://code.claude.com/docs/en/data-usage.md): Documents what Claude Code sends and stores, but a per-message device versus cloud label is not described. [2026-11-22] Apps: cli.
- **ChatGPT: unknown**
  - [https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt](https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt): Only app context sharing is documented. [2026-11-22] Apps: web.
- **Gemini apps: unknown**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): No per-feature statement of device versus cloud versus named provider is shown in the hub. Plans: n/a.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md sections 4.4, 7.1, 7.4). Crossing from Local to BYOK or Cloud needs user action, context selection, secret scan, payload preview, route label, retention disclosure, consent, and a new branch keeping the Local original. Local fails closed.

**With different models, providers and the one subscription.** Labels name provider, model and route for any model; free local inference stays free and needs no account; BYOK is never labelled private like Local.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Per-feature processing disclosure done on all six apps; Local-only chats on mobile, CLI, VS Code, Chrome; CLI blocks Local sessions from using non-local providers; whether all seven crossing steps exist everywhere was not established. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.14, S41.20
- Comparison list ids: none matched; rows without an id: Information shared with apps (web)
- Code: `apps/cli/src/agent/mod.rs`; `apps/mobile/src/features/chat/utils/conversationMode.ts:34`

**Gap.** Full crossing flow not verified on each app.

**Acceptance criteria**

1. A Local chat asked to use a cloud-only tool shows the requirement and offers a fork, never silent routing.
2. The fork shows payload preview and provider label before consent.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-28 Local data controls: clear, keep local, no history

Control over data kept on the device: clear it, keep chats only local, skip saving transcripts, purge by project.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude Code: yes**
  - [https://code.claude.com/docs/en/claude-directory.md](https://code.claude.com/docs/en/claude-directory.md): Transcripts deleted after cleanupPeriodDays (default 30); claude purge removes a project's local data; skip-persistence option. [2026-11-22] Apps: cli.
- **Codex and ChatGPT desktop: yes**
  - [https://learn.chatgpt.com/docs/customization/computer-history.md](https://learn.chatgpt.com/docs/customization/computer-history.md): Computer History stored locally with 48-hour events, clearable by last 10 minutes, hour, day, all, or single item. [2026-11-22] Apps: desktop.
- **Gemini app (consumer, account-side history controls) plus Antigravity and legacy Gemini CLI saved-session deletion; keep-local, no-history and purge-by-project are not documented: partly**
  - [https://support.google.com/gemini/answer/13594961?hl=en](https://support.google.com/gemini/answer/13594961?hl=en) (checked 2026-12-07): Users can turn Keep Activity off, set auto-delete to 3, 18 or 36 months or never, use Temporary Chat, and delete chats manually, with limits such as human-reviewed chats kept up to three years. Plans: Not stated; signed in.
  - [https://geminicli.com/docs/cli/tutorials/session-management/](https://geminicli.com/docs/cli/tutorials/session-management/) (checked 2026-12-07): Legacy Gemini CLI keeps sessions locally and offers --delete-session and /exit --delete to remove history and tool output. Plans: Not stated; Gemini CLI retired for unpaid and Google One users 2026-06-18.
  - [https://antigravity.google/docs/cli/conversations/](https://antigravity.google/docs/cli/conversations/) (checked 2026-12-07): agy conversations clean deletes saved conversations by age, size or ID, with a dry-run check first. Plans: Not stated.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: ledger S41.14-S41.17, S85.23; docs/product/requirements.md section 7.1 (local storage by default)). One action clears all data kept on this device; a retention period for local transcripts; option to not save history.

**With different models, providers and the one subscription.** This is the Local-mode privacy basis; on-device models need no account.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Mobile done (clear, local-only memory); CLI has keep_history off and --no-session-persistence but no retention sweep or purge (C461, CP279, CP294 partial); desktop and web missing clear local data; VS Code has no switch (VP72). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.14, S41.15, S41.16, S41.17, S85.23
- Comparison list ids: C461, C491, CP279, CP288, CP294, VP72
- Code: `apps/mobile/app/(app)/settings/storage.tsx:173`; `apps/cli/src/config.rs:1459`; `apps/cli/src/conversations.rs:220`

**Gap.** Desktop clear-local missing; CLI no retention or purge; VS Code no switch.

**Acceptance criteria**

1. Clear local data on mobile removes chats, memory and cache; app starts empty.
2. CLI retention setting removes sessions older than N days.
3. With history off no transcript file is written.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-29 Diagnostics and telemetry opt-outs

Choice over crash reports, analytics and diagnostic sharing, with a reviewable bundle.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude Code: yes**
  - [https://code.claude.com/docs/en/data-usage.md](https://code.claude.com/docs/en/data-usage.md): Metrics and error reports can be turned off separately; telemetry defaults off on third-party providers; transcript upload to feedback is chosen per submission. [2026-11-22] Apps: cli.
- **Codex: partly**
  - [https://learn.chatgpt.com/docs/agent-approvals-security.md](https://learn.chatgpt.com/docs/agent-approvals-security.md): Opt-in OpenTelemetry export and history persistence settings. [2026-11-22] Apps: cli, desktop.
- **Gemini apps: unknown**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Accidental voice activations may be used to reduce false triggers, but no crash or analytics opt-out for the Gemini apps is described. Plans: n/a.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: ledger S85.14, S88.07). Crash and diagnostics sharing is a visible choice, off by default; support bundle can be reviewed before sharing.

**With different models, providers and the one subscription.** Telemetry carries no prompt content; independent of model.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web (off by default), desktop, CLI, VS Code, Chrome done; CLI product analytics on by default and no single disable-all switch (CP293, CP283). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S85.14, S88.07
- Comparison list ids: CP283, CP293; rows without an id: Crash and error report sharing (web)
- Code: `apps/web/features/settings/sections/PrivacySection.tsx:56-60`; `apps/cli/src/config.rs:82-100`

**Gap.** CLI analytics default on; no DO_NOT_TRACK support.

**Acceptance criteria**

1. Fresh install sends no crash report.
2. CLI analytics can be turned off with one setting.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-30 Data residency

Choice of where customer content is stored or processed.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/15422948-enable-us-only-inference-for-your-organization](https://support.claude.com/en/articles/15422948-enable-us-only-inference-for-your-organization): Enterprise toggle keeps all model processing in the US; inference only, not storage. [2026-11-22] Plans: Enterprise. Apps: web, desktop, cli.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/9903489-data-residency-and-inference-residency-for-chatgpt](https://help.openai.com/en/articles/9903489-data-residency-and-inference-residency-for-chatgpt): Stored at rest in ten listed regions; inference residency separate; some data may leave the region. [2026-11-22] Plans: Enterprise, Edu. Apps: web.
- **Workspace and education accounts through admin data regions; no setting for personal accounts: partly**
  - [https://workspaceupdates.googleblog.com/2026/06/gemini-app-data-regions-support.html](https://workspaceupdates.googleblog.com/2026/06/gemini-app-data-regions-support.html) (checked 2026-12-07): From 2026-06-29 admins can keep Gemini app data in the EU or the US, down to organisational unit level, with storage and processing for Enterprise Plus and Frontline Plus and storage only for Education editions, and end users have no setting. Plans: Enterprise Plus, Frontline Plus, Education Plus and Standard.
  - [https://support.google.com/gemini/answer/13594961](https://support.google.com/gemini/answer/13594961) (checked 2026-12-07): The consumer privacy hub describes no region choice and names only the provider entity by region. Plans: Personal accounts.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/decisions/2026-09-04-region-neutral-data-residency.md). Workspaces can pick a storage region and the product states what stays in-region, per the region-neutral decision.

**With different models, providers and the one subscription.** Routing filters providers by region; if no in-region route exists the feature is unavailable, not rerouted.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web workspaces choose United States or European Union storage; personal accounts US; CLI no choice (C438). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: C438, WP223
- Code: `packages/contracts/compliance/src/data-residency.ts:77-90`

**Gap.** No inference-region guarantee stated; personal accounts fixed.

**Acceptance criteria**

1. EU workspace content is stored in EU; pane lists what may leave the region.

**Verification: not verified.** Comparison file only.

## CAP-privacy-and-data-controls-31 Customer-managed encryption keys

Enterprise keys held in the customer's cloud used to encrypt content.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/15505325-what-are-customer-managed-encryption-keys-cmek](https://support.claude.com/en/articles/15505325-what-are-customer-managed-encryption-keys-cmek): Customer provisions a key in AWS, Google or Azure KMS; chats, projects and files encrypted with it; operations logged. [2026-11-22] Plans: Enterprise. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/20000943-openai-enterprise-key-management-ekm-overview](https://help.openai.com/en/articles/20000943-openai-enterprise-key-management-ekm-overview): Master key in customer's AWS, GCP, Azure or OCI KMS; OpenAI holds only encrypted data keys. [2026-11-22] Plans: Enterprise. Apps: web.
- **Gemini app for Google Workspace (admin console): unknown**
  - [https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): Mentions only client-side encryption limiting Gemini's access to sensitive data and does not state customer-managed keys for the Gemini app. Plans: Workspace.
  - [https://knowledge.workspace.google.com/admin/generative-ai/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/generative-ai/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): The Workspace Gemini Privacy Hub does not mention customer-managed keys and describes only client-side encryption, which limits what Gemini can read. Plans: Qualifying Google Workspace editions.
  - [https://knowledge.workspace.google.com/admin/generative-ai](https://knowledge.workspace.google.com/admin/generative-ai) (checked 2026-12-07): The Generative AI admin index lists no encryption-key page; look under Admin console > Security > Data protection and encryption. Plans: Google Workspace.

The study marked this Gemini value as needing a hands-on check in the signed-in product.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (inferred; source: competitor parity). Enterprise workspaces can bring a key that protects stored content; unsupported features are named.

**With different models, providers and the one subscription.** Applies to AGI-stored content; provider copies follow provider terms.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web: a workspace key seals only the audit-stream destination secret. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: WP221, WP222
- Code: `apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx:357`

**Gap.** Chats and files not covered by the key.

**Acceptance criteria**

1. Revoking the key makes covered content unreadable; the pane lists what the key covers.

**Verification: not verified.** Comparison file only.

## CAP-privacy-and-data-controls-32 Admin audit log and compliance export

Exports of admin and content activity for workspace owners.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/9970975-access-audit-logs](https://support.claude.com/en/articles/9970975-access-audit-logs): Owners export 180 days of audit logs; contents excluded; Compliance API for content. [2026-11-22] Plans: Enterprise. Apps: web.
  - [https://support.claude.com/en/articles/15167101-get-started-with-claude-compliance-api-integrations](https://support.claude.com/en/articles/15167101-get-started-with-claude-compliance-api-integrations): Compliance API exposes chats, files, projects and session content plus activity feed. [2026-11-22] Plans: Enterprise. Apps: web.
- **ChatGPT: yes**
  - [https://help.openai.com/en/articles/10128477-chatgpt-enterprise-and-edu-release-notes](https://help.openai.com/en/articles/10128477-chatgpt-enterprise-and-edu-release-notes): Compliance Logs Platform with audit, authentication and Codex logs as JSONL exports. [2026-11-22] Plans: Enterprise. Apps: web.
- **Gemini app in Google Workspace: yes**
  - [https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub) (checked 2026-12-07): Admins can read audit logs of user interactions with the Gemini app through the Reporting API; a Vault eDiscovery statement for the app is not on the page. Plans: Qualifying Workspace editions.

**All three leaders have this: build now.** AGI is partly built as of 2026-12-12.

**AGI status as of 2026-12-12: partly built.** Basis: re-traced against main on 2026-12-12.

Missing: No content-level compliance API (CAP-017 is In Progress); the CLI writes no audit export.

Entry point: Workspace settings > Audit Size of the work: large.

- web: built: audit read plus JSONL export gated on audit.read and the audit_export policy, signed SIEM streaming UI
- mobile: not applicable
- desktop: shows hosted web app
- cli: none (no audit export)
- chrome: not checked
- vscode: not checked

- Code (re-traced 2026-12-12): `apps/web/app/api/settings/organization/audit/export/route.ts:36-69`; `apps/web/features/workspace-console/components/WorkspaceAuditStreaming.tsx:106`; `audit/registers/capability-gaps.csv:18 (CAP-017 In Progress)`

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 5 (Audit trails)). Workspace audit export and event streaming; content-level access only with legal hold.

**With different models, providers and the one subscription.** Logs name model and provider per event; no content in logs by default.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Web: JSONL export and signed SIEM streaming; no content-level compliance API. The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: C420, WP217; rows without an id: Compliance and audit log export (web)
- Code: `apps/web/features/workspace-console/components/WorkspaceAuditStreaming.tsx:106`

**Gap.** No content-level API; CLI writes no audit export.

**Acceptance criteria**

1. Admin export contains a settings change within one minute.
2. Non-admin cannot export.

**Verification: not verified.** Comparison file only.

## CAP-privacy-and-data-controls-33 Browser and computer agent data handling

What screenshots, cookies and sign-ins the agent keeps, and controls to clear them.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude: yes**
  - [https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely](https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely): Screenshots capture visible tab content and enter the conversation; side-panel sessions stored in history. [2026-11-22] Plans: Pro, Max, Ultra, Team, Enterprise. Apps: chrome.
  - [https://support.claude.com/en/articles/18442783-use-the-cloud-browser-in-claude](https://support.claude.com/en/articles/18442783-use-the-cloud-browser-in-claude): Claude sees open pages; sign-in persists for the task; passwords hidden best-effort. [2026-11-22] Plans: Pro, Max, Ultra. Apps: web, desktop, ios, android.
- **ChatGPT; Codex: yes**
  - [https://help.openai.com/en/articles/20001280-using-cloud-browser-in-chatgpt](https://help.openai.com/en/articles/20001280-using-cloud-browser-in-chatgpt): Settings clears cloud browser cookies per site or all. [2026-11-22] Plans: Paid plans. Apps: web, ios, android.
  - [https://learn.chatgpt.com/docs/customization/computer-history.md](https://learn.chatgpt.com/docs/customization/computer-history.md): Codex Computer History: local, clearable, prompt-injection and token notices. [2026-11-22] Apps: desktop.
- **Gemini web app (Tasks in Gemini, screen automation): partly**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Covers remote browser and computer use under Tasks in Gemini and states deleting history does not delete remote browser or code-execution data; no control to clear the agent's cookies or screenshots is described. Plans: Plan gating not stated.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 4.4 (browser/computer-use actions know their trust boundary)). State what screenshots and browser data are kept, where, and offer clearing; browsing requires site grants.

**With different models, providers and the one subscription.** Screenshots sent to a provider are labelled; Local computer use stays on device unless a crossing is consented.

**Current implementation, as this trace read it on 2026-11-24: partly built.** Chrome: browser sites grants done; desktop: computer apps grants done; no hosted cloud browser on web or mobile (W295, M173 missing). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: S41.13, S85.10, S86.17, S86.18
- Comparison list ids: M173, W295
- Code: `apps/extension/src/features/observability/automationAudit.ts:16`

**Gap.** No private browser session (S41.13 missing); no cookie clearing.

**Acceptance criteria**

1. A browsing task shows which sites it may use; screenshot retention is stated; the user can clear browser data.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-34 Secret and payment-data protection

Keeping credentials and card data out of prompts, transcripts and spawned commands.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; Gemini: official pages read 2026-12-07)

- **Claude Code: yes**
  - [https://code.claude.com/docs/en/env-vars.md](https://code.claude.com/docs/en/env-vars.md): Subprocess scrub strips credentials from shell, hook and MCP environments. [2026-11-22] Apps: cli.
  - [https://code.claude.com/docs/en/claude-code-on-the-web.md](https://code.claude.com/docs/en/claude-code-on-the-web.md): GitHub credentials stay server-side behind a proxy in cloud sessions. [2026-11-22] Apps: web.
- **ChatGPT; Codex: partly**
  - [https://help.openai.com/en/articles/12429613-customer-responsibilities-in-safeguarding-financial-data](https://help.openai.com/en/articles/12429613-customer-responsibilities-in-safeguarding-financial-data): Cardholder data must not be entered in chats or files. [2026-11-22] Apps: web.
  - [https://learn.chatgpt.com/docs/config-file/config-basic.md](https://learn.chatgpt.com/docs/config-file/config-basic.md): shell_environment_policy controls variables for spawned commands. [2026-11-22] Apps: cli, ide.
- **Gemini web app and agentic calling: partly**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): Tells people not to enter login or payment details during screen automation and says agentic calls will not share card numbers, passwords or health information. Plans: Plan gating not stated.

**AGI status as of 2026-11-24: partly built.** Basis: record of 2026-11-24 (not verified).

**AGI requirement** (stated requirement; source: docs/product/requirements.md section 7.4 step 3). A secret scan and redaction warning before any Local-to-Cloud crossing; credentials scrubbed from child processes.

**With different models, providers and the one subscription.** Scan runs before the provider call so it holds for every model.

**Current implementation, as this trace read it on 2026-11-24: partly built.** CLI scrubs and redacts credentials but has no credential-swapping proxy (C473); users cannot set env include or exclude lists (CP280); VS Code keeps secret-looking names out of snapshots (VP71). The feature pages and the ledger may say otherwise per app; follow the item links.

- Capability ledger items: none matched
- Comparison list ids: C473, CP280, VP71, WP233
- Code: `apps/cli/src/secret_redaction.rs:1-10`; `apps/cli/src/sandbox.rs:630-640`

**Gap.** No user policy; no card-data warning found.

**Acceptance criteria**

1. A prompt containing an API key prompts a warning before leaving the device.
2. Spawned commands do not inherit provider credentials.

**Verification: not verified.** Code reading only.

## CAP-privacy-and-data-controls-35 Auto-delete period for saved activity

A setting that deletes saved chats older than a chosen age, with a stated default.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude: unknown**
  - no official page found
- **ChatGPT: unknown**
  - no official page found
- **Gemini web app and mobile apps (IMG_1365 shows Deleting activity older than 18 months): yes**
  - [https://support.google.com/gemini/answer/13278892](https://support.google.com/gemini/answer/13278892) (checked 2026-12-07): Activity older than 18 months is deleted by default and the person can choose 3 months, 36 months or no auto-delete. Plans: All personal accounts.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-privacy-and-data-controls-36 History off switch with brief retention

A master switch that stops chats appearing in history and personalization while the provider keeps them for a short fixed period.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude: unknown**
  - no official page found
- **ChatGPT: unknown**
  - no official page found
- **Gemini web app and mobile apps: yes**
  - [https://support.google.com/gemini/answer/13278892](https://support.google.com/gemini/answer/13278892) (checked 2026-12-07): Turning History off (or off and delete) keeps chats about two months for service, feedback and safety, hides them from History and removes connected apps except device assistance, Messages, Phone and WhatsApp. Plans: All personal accounts 18 and over.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-privacy-and-data-controls-37 Human review disclosure with three-year retention

The product tells people a sample of chats is read by reviewers, de-linked from the account, and kept longer than normal retention.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude: unknown**
  - no official page found
- **ChatGPT: unknown**
  - no official page found
- **Gemini Apps Privacy Hub: yes**
  - [https://support.google.com/gemini/announcements/15294201](https://support.google.com/gemini/announcements/15294201) (checked 2026-12-07): A sample is read by trained reviewers after being disconnected from the account, kept up to three years even after deletion, and users are told not to enter confidential information. Plans: All personal accounts.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## Unresolved product choices

Decisions this topic needs from the owner. Nothing here has been decided.

- Whether to build locked chats behind a PIN or device check (only ChatGPT documents it).
- Whether to add a per-account zero data retention switch and a HIPAA or BAA offering, or keep stating that none exists.
- Whether to match Claude's fixed never-remembered data classes and sensitive-topics opt-in, or keep a user-managed never-remember list.
- Whether Free and Plus-style consumer retention periods should be stated as day counts in the pane, and which numbers.
- Whether chat deletion from the sidebar should go to Recently deleted like other paths, or stay permanent with its current copy.
- Whether CLI, VS Code and Chrome should get their own training, temporary-chat and delete-all controls or defer to the account setting.
- Whether to build a private or cloud browser session with cookie clearing.
- Whether to offer Lockdown mode on desktop, CLI and extensions.
- Whether to add a feedback record and a statement of feedback-upload exceptions to training.
- Whether Business admins can enforce MFA, which ChatGPT documents it cannot.

## Could not establish

- Whether Claude has account MFA, passkeys, Lockdown, locked chats, a security activity log or Recently deleted chats: the catalogue shows none of these, so Claude is marked unknown, not no.
- Claude consumer chat retention periods on the chat product pages: the 5 years versus 30 days figures come only from the Claude Code data-usage page.
- Whether the AGI workspace policy states no training for workspace content.
- Whether all seven Local-to-Cloud crossing steps exist on every app.
- Any person-seen result for training switches, temporary chat, export, account deletion, sessions, MFA, passkeys or Lockdown: the web scorecard has no privacy row, only memory (W-12), sharing (W-14) and chat delete (W-13).
- Comparison rows marked 'searched' record a code search, not a product test; ledger status words come from code reading.
- Exact line numbers in code evidence were not each re-opened; only PrivacySection.tsx, temporary-chat-policy.ts, config.rs and the delete-account and export routes were opened.
- Mobile, desktop, CLI, VS Code and Chrome scorecards were not read for privacy rows.
