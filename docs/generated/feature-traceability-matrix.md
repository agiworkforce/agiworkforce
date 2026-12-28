<!-- GENERATED FILE, do not edit.
     Source: docs/agent-context/feature-documents.json and the ledger, catalog, evidence and help files it is joined with
     Render: node scripts/generate-doc-matrices.mjs
     Verify: pnpm check:doc-matrices -->

# Feature traceability matrix

Each of the 63 major features, followed from the objective it serves to what is measured
after release. A cell says whether that link exists, not whether the feature is finished: the
state of each surface is in `docs/product/surface-feature-matrix.md`, open defects are in
`audit/registers/known-flaws.md`, and whether a release may go out is decided by
`scripts/check-audit-progress.mjs`, not here.

- **Requirement, Architecture, Contract, Security, QA steps, Runbook** and **Analytics** are
  written by hand in `docs/agent-context/feature-documents.json`. n/a means the file says why none is needed.
- **Criteria** and **Passing run** come from `audit/ledger/ecosystem-capability-ledger.jsonl` and
  `audit/ledger/verification-records.jsonl`. A passing run is one recorded pass for at least one
  requirement item of the feature, on at least one surface; it may have gone out of date
  (`pnpm evidence:affected`).
- **Code** and **Tests** come from `knowledge-base/graph/edges.jsonl`, which was read from the code on
  the date in `knowledge-base/20-features/catalog.json` (`content_read_on`), so a later change is
  not in it.
- **Help article** joins `apps/web/lib/support/doc-metadata.ts` through the feature catalog.

## Objectives

| Objective | What it is | Owner |
| --- | --- | --- |
| Public Free launch | What a Free account is meant to get on the six surfaces, and what the launch needs around it | `docs/product/commercial.md` |
| Paid plans | What starts at a paid plan. No plan is sold before 2027-01-01, and opening checkout is the founder's decision | `docs/product/roadmap.md` |
| Team and Enterprise | What an owner or administrator needs to govern a workspace, and the staff controls that support it | `docs/product/enterprise-readiness.md` |
| Developer products | AGI Code, the CLI and VS Code as one developer ecosystem on the person's own computer | `docs/product/definition.md` |
| Kept off or not settled | Built and switched off, built with nothing that offers it yet, or mapped with no entry point, until a recorded decision or the missing piece opens it | `docs/architecture/release-architecture.md` |

## Links per feature

| Feature | Objective | Requirement | Criteria | Architecture | Contract | Code | Security | QA steps | Tests | Passing run | Runbook | Help article | Analytics |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chat | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Starters on the empty chat home, from the shared registry | Public Free launch | yes | yes | n/a | yes | yes | n/a | yes | yes | **no** | n/a | **no** | **no** |
| History | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | **no** |
| Projects | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Files and artifacts | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Library | Public Free launch | yes | yes | **no** | yes | yes | yes | yes | yes | **no** | yes | yes | yes |
| Memory | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | **no** |
| Search | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Multi-step tasks | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | **no** | yes |
| Settings | Public Free launch | yes | yes | **no** | yes | yes | **no** | yes | yes | yes | yes | yes | **no** |
| Media model preference | Paid plans | **no** | yes | **no** | yes | yes | n/a | yes | **no** | **no** | n/a | **no** | **no** |
| Routing choice under Auto | Paid plans | **no** | yes | yes | yes | yes | n/a | yes | yes | **no** | n/a | yes | **no** |
| Show model name under responses | Public Free launch | yes | yes | n/a | yes | yes | n/a | yes | **no** | **no** | n/a | **no** | n/a |
| Plan status | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Suspended or locked account notice | Public Free launch | **no** | yes | yes | yes | yes | yes | yes | yes | **no** | yes | **no** | n/a |
| Help | Public Free launch | yes | yes | **no** | **no** | yes | n/a | yes | yes | **no** | n/a | yes | **no** |
| Support messenger and cases | Public Free launch | yes | yes | yes | yes | yes | **no** | yes | yes | **no** | yes | yes | n/a |
| Sponsored cards | Kept off or not settled | yes | yes | yes | yes | yes | **no** | yes | yes | yes | yes | **no** | n/a |
| Fast mode | Kept off or not settled | **no** | yes | yes | yes | yes | n/a | yes | yes | **no** | n/a | yes | **no** |
| Deep Research | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | yes | yes |
| Council | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | **no** | **no** |
| Study | Public Free launch | yes | yes | **no** | yes | yes | **no** | yes | yes | **no** | n/a | **no** | **no** |
| Analyze | Kept off or not settled | **no** | yes | **no** | **no** | yes | **no** | **no** | yes | yes | **no** | **no** | **no** |
| Image generation | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | **no** |
| Video generation | Paid plans | yes | yes | yes | yes | yes | **no** | yes | yes | **no** | yes | yes | **no** |
| Voice | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Camera | Public Free launch | yes | yes | **no** | **no** | yes | **no** | yes | yes | **no** | n/a | **no** | **no** |
| Screen sharing | Public Free launch | **no** | yes | **no** | yes | yes | **no** | yes | yes | **no** | n/a | **no** | **no** |
| Connectors | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Google account limit before verification | Public Free launch | **no** | yes | yes | **no** | yes | **no** | **no** | yes | yes | yes | yes | n/a |
| Skills | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | yes | yes |
| Plugins | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | **no** | **no** | yes |
| MCP | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | **no** |
| Tool approvals | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | yes | n/a | yes | **no** |
| Connected apps in artifacts | Kept off or not settled | **no** | yes | **no** | yes | yes | yes | yes | yes | **no** | **no** | **no** | **no** |
| Code sessions | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | **no** |
| AGI Code window | Kept off or not settled | yes | **no** | yes | yes | **no** | yes | yes | **no** | **no** | **no** | **no** | **no** |
| Repository context | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | yes | **no** |
| Terminal | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | yes | n/a | **no** | **no** |
| Git | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | **no** | **no** |
| Diffs | Developer products | yes | yes | **no** | yes | yes | n/a | yes | yes | **no** | n/a | **no** | yes |
| Browser verification | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | yes | yes |
| Cloud tasks | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | **no** | yes |
| Local runtime | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | **no** | n/a |
| BYOK | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | yes | n/a | yes | n/a |
| Global voice | Public Free launch | yes | yes | yes | yes | yes | **no** | yes | yes | **no** | n/a | **no** | **no** |
| Computer use | Public Free launch | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | **no** | yes |
| Filesystem | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | **no** | **no** |
| Updater | Public Free launch | yes | yes | yes | **no** | yes | yes | yes | yes | **no** | yes | yes | **no** |
| Scheduled tasks | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | **no** | **no** |
| Agents | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | **no** | yes | **no** |
| Hooks | Developer products | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | **no** | **no** |
| Remote control | Kept off or not settled | yes | yes | yes | yes | yes | yes | yes | yes | **no** | **no** | **no** | yes |
| Event triggers | Paid plans | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | yes | **no** |
| SSO | Kept off or not settled | yes | yes | yes | yes | yes | **no** | yes | yes | **no** | yes | yes | n/a |
| Policy effects | Team and Enterprise | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | yes | n/a |
| Model restrictions | Team and Enterprise | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | yes | n/a |
| Connector restrictions | Team and Enterprise | yes | yes | yes | yes | yes | **no** | yes | yes | **no** | n/a | **no** | n/a |
| Sharing restrictions | Team and Enterprise | yes | yes | **no** | yes | yes | **no** | yes | yes | **no** | n/a | **no** | n/a |
| Audit visibility | Team and Enterprise | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | yes | n/a |
| Managed-compute restrictions | Team and Enterprise | yes | yes | yes | yes | yes | yes | yes | yes | **no** | n/a | yes | n/a |
| Administration | Team and Enterprise | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | yes | n/a |
| Operator route override (staff routing control) | Team and Enterprise | yes | yes | yes | yes | yes | yes | yes | yes | **no** | yes | yes | n/a |

## Missing links

| Link | Features without it | Which |
| --- | --- | --- |
| Requirement | 8 | Media model preference; Routing choice under Auto; Suspended or locked account notice; Fast mode; Analyze; Screen sharing; Google account limit before verification; Connected apps in artifacts |
| Criteria | 1 | AGI Code window |
| Architecture | 11 | Library; Settings; Media model preference; Help; Study; Analyze; Camera; Screen sharing; Connected apps in artifacts; Diffs; Sharing restrictions |
| Contract | 5 | Help; Analyze; Camera; Google account limit before verification; Updater |
| Code | 1 | AGI Code window |
| Security | 13 | Settings; Support messenger and cases; Sponsored cards; Study; Analyze; Video generation; Camera; Screen sharing; Google account limit before verification; Global voice; SSO; Connector restrictions; Sharing restrictions |
| QA steps | 2 | Analyze; Google account limit before verification |
| Tests | 3 | Media model preference; Show model name under responses; AGI Code window |
| Passing run | 43 | Starters on the empty chat home, from the shared registry; Library; Multi-step tasks; Media model preference; Routing choice under Auto; Show model name under responses; Suspended or locked account notice; Help; Support messenger and cases; Fast mode; Deep Research; Council; Study; Video generation; Camera; Screen sharing; Skills; Connected apps in artifacts; AGI Code window; Repository context; Git; Diffs; Browser verification; Cloud tasks; Local runtime; Global voice; Computer use; Filesystem; Updater; Scheduled tasks; Agents; Hooks; Remote control; Event triggers; SSO; Policy effects; Model restrictions; Connector restrictions; Sharing restrictions; Audit visibility; Managed-compute restrictions; Administration; Operator route override (staff routing control) |
| Runbook | 7 | Analyze; Plugins; MCP; Connected apps in artifacts; AGI Code window; Agents; Remote control |
| Help article | 27 | Starters on the empty chat home, from the shared registry; Multi-step tasks; Media model preference; Show model name under responses; Suspended or locked account notice; Sponsored cards; Council; Study; Analyze; Camera; Screen sharing; Plugins; Connected apps in artifacts; AGI Code window; Terminal; Git; Diffs; Cloud tasks; Local runtime; Global voice; Computer use; Filesystem; Scheduled tasks; Hooks; Remote control; Connector restrictions; Sharing restrictions |
| Analytics | 30 | Starters on the empty chat home, from the shared registry; History; Memory; Settings; Media model preference; Routing choice under Auto; Help; Fast mode; Council; Study; Analyze; Image generation; Video generation; Camera; Screen sharing; MCP; Tool approvals; Connected apps in artifacts; Code sessions; AGI Code window; Repository context; Terminal; Git; Global voice; Filesystem; Updater; Scheduled tasks; Agents; Hooks; Event triggers |

## Where each feature is written down

### Chat

Matrix id `chat`, 184 requirement items in 55 catalog features.

- Product requirement: `docs/product/requirements.md#61-universal-composer`, `docs/product/requirements.md#62-universal-chat-concepts`, `docs/product/requirements.md#11-website-requirements`
- Architecture: `docs/architecture/chat-turn-pipeline.md`, `docs/architecture/model-selection.md`, `docs/architecture/provider-routing.md`
- Contract: `packages/contracts/cloud-contracts/src/conversations.ts`, `apps/web/public/openapi.json`, `apps/web/db/neon/0001_mvp_chat.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`, `docs/security/threat-model.md#hosted-agent-and-its-tools`, `docs/architecture/trust-boundaries.md`
- QA steps: `docs/qa/chat/composer-new-chat.md`, `docs/qa/chat/transcript-and-message-actions.md`, `docs/qa/chat/guest-chat.md`, `docs/qa/mobile/chat-composer.md`, `docs/qa/chrome/install-sign-in-and-panel.md`, `docs/qa/vscode/chat-view.md`, `docs/qa/cli/install-sign-in-and-chat.md`
- Runbook: `docs/runbooks/provider-outage.md#a-model-provider-or-a-gateway`, `docs/runbooks/incident-response.md#identity-chat-or-voice-unhealthy-and-any-other-vendor`
- Help articles: `chat-basics`, `report-a-problem`, `temporary-chats`
- Analytics events: `first_chat`, `first_useful_response`, `activation`, `assistant_response`, `response_regenerated`, `generation_stopped`

### Starters on the empty chat home, from the shared registry

Matrix id `home-starters`, 1 requirement items in 1 catalog features.

- Product requirement: `docs/specs/chat-home-starters/README.md`
- Architecture: not needed: one shared list of starters shown by one component; the spec describes it
- Contract: `packages/ui/unified-chat/src/lib/homeStarterDefinitions.ts`
- Security: not needed: a starter only prepares the message box or opens a menu that already has its own checks; the person still sends
- QA steps: `docs/qa/chat/composer-drafts-queue-and-files.md`
- Runbook: not needed: nothing runs on the server for it
- Help articles: **gap**
- Analytics events: **gap**

### History

Matrix id `history`, 7 requirement items in 7 catalog features.

- Product requirement: `docs/product/requirements.md#62-universal-chat-concepts`, `docs/product/requirements.md#234-free-launch-gate`
- Architecture: `docs/architecture/overview.md#cross-device-sync-semantics`, `docs/architecture/database.md#main-entities`
- Contract: `packages/contracts/cloud-contracts/src/conversations.ts`, `packages/contracts/cloud-contracts/src/sync.ts`, `apps/web/db/neon/0001_mvp_chat.sql`
- Security: `docs/security/threat-model.md#web-app-and-api`, `docs/security/security.md#5-data-retention-erasure-and-legal-hold`
- QA steps: `docs/qa/chat/chats-list-and-conversation-menu.md`, `docs/qa/settings/privacy-safety-and-chat-data.md`, `docs/qa/mobile/drawer-lists-and-search.md`, `docs/qa/cli/commands-sessions-and-background.md`
- Runbook: `docs/runbooks/business-continuity.md#backup-behaviour-by-synced-object`
- Help articles: `privacy-controls`, `search`
- Analytics events: **gap**

### Projects

Matrix id `projects`, 42 requirement items in 11 catalog features.

- Product requirement: `docs/product/requirements.md#234-free-launch-gate`, `docs/product/requirements.md#63-universal-sidebar-concepts`
- Architecture: `docs/architecture/memory-and-context.md`, `docs/architecture/overview.md#cross-surface-data-ownership`, `docs/architecture/database.md#main-entities`
- Contract: `packages/contracts/cloud-contracts/src/projects.ts`, `packages/contracts/cloud-contracts/src/project-knowledge.ts`, `apps/web/db/neon/0006_projects.sql`
- Security: `docs/security/threat-model.md#web-app-and-api`, `docs/security/upload-scanning.md`
- QA steps: `docs/qa/projects/projects-list-and-create.md`, `docs/qa/projects/project-page-and-sources.md`, `docs/qa/projects/project-sharing.md`, `docs/qa/mobile/projects.md`, `docs/qa/cli/commands-projects-artifacts-and-images.md`
- Runbook: `docs/runbooks/business-continuity.md#backup-behaviour-by-synced-object`
- Help articles: `projects`
- Analytics events: `project_created`

### Files and artifacts

Matrix id `files`, 113 requirement items in 34 catalog features.

- Product requirement: `docs/product/requirements.md#17-files-artifacts-and-generated-output`, `docs/product/requirements.md#94-files`, `docs/product/requirements.md#95-artifacts`, `docs/specs/large-file-uploads/spec.md`
- Architecture: `docs/architecture/overview.md#generated-files-and-compute`, `docs/architecture/overview.md#chat-file-uploads`
- Contract: `packages/contracts/cloud-contracts/src/chat-file-intake.ts`, `packages/contracts/cloud-contracts/src/artifact-index.ts`, `apps/web/db/neon/0039_artifact_cloud_sync.sql`
- Security: `docs/security/upload-scanning.md`, `docs/security/security.md#16a-artifact-preview-frame`, `docs/security/threat-model.md#cloud-sandboxes-and-artifacts`
- QA steps: `docs/qa/chat/artifacts-panel.md`, `docs/qa/chat/artifact-editing.md`, `docs/qa/chat/artifact-editing-decks-and-study.md`, `docs/qa/chat/shared-artifacts-and-gallery.md`, `docs/qa/mobile/artifacts-and-files.md`, `docs/qa/chrome/answers-artifacts-and-files.md`
- Runbook: `docs/runbooks/provider-outage.md#files-cloudflare-r2`, `docs/runbooks/artifact-sandbox-cloudflare.md`
- Help articles: `artifacts`, `chat-basics`, `files-and-attachments`, `library`
- Analytics events: `file_uploaded`, `file_processed`

### Library

Matrix id `library`, 20 requirement items in 10 catalog features.

- Product requirement: `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: **gap**
- Contract: `packages/contracts/cloud-contracts/src/library.ts`, `apps/web/db/neon/0036_media_assets.sql`
- Security: `docs/security/threat-model.md#web-app-and-api`
- QA steps: `docs/qa/library/library-and-files.md`, `docs/qa/mobile/drawer-lists-and-search.md`
- Runbook: `docs/runbooks/provider-outage.md#files-cloudflare-r2`
- Help articles: `library`
- Analytics events: `library_item_opened`

### Memory

Matrix id `memory`, 62 requirement items in 23 catalog features.

- Product requirement: `docs/product/requirements.md#18-memory-requirements`, `docs/product/requirements.md#96-memory`
- Architecture: `docs/architecture/memory-and-context.md`
- Contract: `packages/contracts/types/src/memory-wire.ts`, `packages/contracts/cloud-contracts/src/memory-summary.ts`, `apps/web/db/neon/0010_memory.sql`
- Security: `docs/security/threat-model.md#hosted-agent-and-its-tools`, `docs/security/security.md#11-managed-cloud-default-tool-authority`
- QA steps: `docs/qa/settings/personalization-and-memory.md`, `docs/qa/mobile/settings-memory-and-personalization.md`, `docs/qa/mobile/settings-memory-import-and-reflect.md`, `docs/qa/cli/commands-account-and-memory.md`
- Runbook: `docs/runbooks/business-continuity.md#backup-behaviour-by-synced-object`
- Help articles: `chat-basics`, `custom-instructions`, `memory`
- Analytics events: **gap**

### Search

Matrix id `search`, 32 requirement items in 9 catalog features.

- Product requirement: `docs/product/requirements.md#234-free-launch-gate`, `docs/product/requirements.md#63-universal-sidebar-concepts`
- Architecture: `docs/architecture/memory-and-context.md#retrieval`
- Contract: `packages/contracts/types/src/search-provider.ts`, `packages/contracts/types/src/web-search-citations.ts`
- Security: `docs/security/security.md#11a-lethal-trifecta-escalation-and-its-published-limits`
- QA steps: `docs/qa/chat/search-palette-and-shortcuts.md`, `docs/qa/chat/answer-blocks.md`, `docs/qa/mobile/drawer-lists-and-search.md`
- Runbook: `docs/runbooks/provider-outage.md#web-search`
- Help articles: `search`
- Analytics events: `tool_call`

### Multi-step tasks

Matrix id `work`, 34 requirement items in 11 catalog features.

- Product requirement: `docs/product/requirements.md#20-scheduled-tasks-dispatch-and-automations`, `docs/product/requirements.md#93-tool-events`
- Architecture: `docs/architecture/agent-runtime.md`, `docs/architecture/background-work-and-events.md#durable-workflows`
- Contract: `packages/contracts/cloud-contracts/src/cloud-agent-runs.ts`, `packages/contracts/types/src/cross-device.ts`, `apps/web/db/neon/0061_cloud_agent_runs.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`, `docs/security/threat-model.md#hosted-agent-and-its-tools`
- QA steps: `docs/qa/chat/tools-approvals-and-tasks.md`, `docs/qa/chat/chats-list-and-conversation-menu.md`, `docs/qa/mobile/tasks-research-and-reports.md`
- Runbook: `docs/runbooks/provider-outage.md#code-sandboxes-e2b`
- Help articles: **gap**
- Analytics events: `work_run_finished`

### Settings

Matrix id `settings`, 80 requirement items in 38 catalog features.

- Product requirement: `docs/product/requirements.md#16-settings-requirements`, `docs/product/requirements.md#65-universal-settings-sections`
- Architecture: **gap**
- Contract: `packages/contracts/types/src/settings-scope-registry.json`, `packages/contracts/types/src/settings-scopes.ts`, `apps/web/db/neon/0028_user_settings.sql`
- Security: **gap**
- QA steps: `docs/qa/settings/settings-window-and-search.md`, `docs/qa/settings/general-appearance-keyboard.md`, `docs/qa/settings/capabilities-voice-notifications.md`, `docs/qa/mobile/settings-general-and-look.md`, `docs/qa/desktop/desktop-settings.md`, `docs/qa/vscode/settings.md`, `docs/qa/chrome/options.md`
- Runbook: `docs/runbooks/business-continuity.md#backup-behaviour-by-synced-object`
- Help articles: `account-security`, `chat-basics`, `delete-your-account`, `export-your-data`, `keyboard-shortcuts`, `memory`, `personalization`, `privacy-controls`, `search`, `sharing-conversations`
- Analytics events: **gap**

### Media model preference

Matrix id `media-model-preference`, 1 requirement items in 1 catalog features.

- Product requirement: **gap**
- Architecture: **gap**
- Contract: `packages/contracts/cloud-contracts/src/me.ts`
- Security: not needed: it saves one model name; the server still checks the plan and the route on each request
- QA steps: `docs/qa/settings/general-appearance-keyboard.md`
- Runbook: not needed: a saved choice; there is nothing to operate
- Help articles: **gap**
- Analytics events: **gap**

### Routing choice under Auto

Matrix id `routing-choice`, 5 requirement items in 3 catalog features.

- Product requirement: **gap**
- Architecture: `docs/architecture/model-selection.md#plans-auto-and-the-picker-choices`
- Contract: `packages/contracts/types/src/routing-profile-choice.ts`
- Security: not needed: it orders routes that admission already allowed; it opens none
- QA steps: `docs/qa/chat/composer-new-chat.md`, `docs/qa/chat/models-and-effort.md`
- Runbook: not needed: a saved choice; there is nothing to operate
- Help articles: `models-and-reasoning`, `providers-and-models`
- Analytics events: **gap**

### Show model name under responses

Matrix id `show-model-name`, 1 requirement items in 1 catalog features.

- Product requirement: `docs/product/requirements.md#62-universal-chat-concepts`
- Architecture: not needed: one display switch in the settings document
- Contract: `packages/contracts/types/src/display-preferences.ts`
- Security: not needed: it hides or shows a line of text
- QA steps: `docs/qa/settings/general-appearance-keyboard.md`
- Runbook: not needed: a display switch; there is nothing to operate
- Help articles: **gap**
- Analytics events: not needed: a display switch; no metric or decision reads it

### Plan status

Matrix id `plan-status`, 65 requirement items in 22 catalog features.

- Product requirement: `docs/product/requirements.md#164-billing`, `docs/product/requirements.md#165-usage`
- Architecture: `docs/architecture/billing-and-pricing.md`, `docs/architecture/credits.md`
- Contract: `packages/contracts/types/src/billing-catalog.ts`, `packages/contracts/types/src/account-usage-wire.ts`, `apps/web/db/neon/0003_subscriptions.sql`
- Security: `docs/security/threat-model.md#web-app-and-api`
- QA steps: `docs/qa/settings/usage.md`, `docs/qa/billing/plans-and-upgrade.md`, `docs/qa/billing/billing-invoices-and-top-ups.md`, `docs/qa/chat/limits-and-upgrade-cards.md`, `docs/qa/mobile/limits-and-plans.md`
- Runbook: `docs/runbooks/billing-support-and-refunds.md`
- Help articles: `troubleshooting`, `usage-and-credits`
- Analytics events: `plan_changed`

### Suspended or locked account notice

Matrix id `account-standing`, 1 requirement items in 1 catalog features.

- Product requirement: **gap**
- Architecture: `docs/architecture/auth-and-authorization.md`
- Contract: `packages/contracts/cloud-contracts/src/account-standing.ts`
- Security: `docs/security/security.md#15-enforcement-machinery-a-what-happens-on-violation-section-may-cite`, `docs/security/threat-model.md#web-app-and-api`
- QA steps: `docs/qa/account/recovery-and-suspension.md`
- Runbook: `docs/runbooks/admin-surfaces.md#suspending-an-account-and-answering-an-appeal`
- Help articles: **gap**
- Analytics events: not needed: the audit trail records every suspension and restoration

### Help

Matrix id `help`, 5 requirement items in 4 catalog features.

- Product requirement: `docs/product/requirements.md#11-website-requirements`, `docs/product/requirements.md#64-universal-account-menu`
- Architecture: **gap**
- Contract: **gap**
- Security: not needed: public articles; they hold no customer data
- QA steps: `docs/qa/public/help-blog-and-library.md`, `docs/qa/mobile/support-legal-and-phone-extras.md`
- Runbook: not needed: articles are files in the repository and go out with a web release
- Help articles: `search`, `troubleshooting`
- Analytics events: **gap**

### Support messenger and cases

Matrix id `support-messenger`, 1 requirement items in 1 catalog features.

- Product requirement: `docs/specs/support-ecosystem/README.md`, `docs/product/requirements.md#11-website-requirements`
- Architecture: `docs/specs/support-ecosystem/README.md`, `docs/architecture/database.md#main-entities`
- Contract: `packages/contracts/cloud-contracts/src/support.ts`, `apps/web/db/neon/0024_support_tickets.sql`, `apps/web/db/neon/0089_support_live_handoff.sql`
- Security: **gap**
- QA steps: `docs/qa/support/messenger.md`, `docs/qa/support/desk.md`
- Runbook: `docs/runbooks/support-operations.md`
- Help articles: `troubleshooting`
- Analytics events: not needed: the support tables record cases, times and ratings for everyone who wrote

### Sponsored cards

Matrix id `ads`, 2 requirement items in 1 catalog features.

- Product requirement: `docs/specs/ads-pilot/README.md#requirements`
- Architecture: `docs/specs/ads-pilot/README.md`
- Contract: `packages/contracts/cloud-contracts/src/ads.ts`, `apps/web/db/neon/0469_ads_pilot.sql`
- Security: **gap**
- QA steps: `docs/qa/chat/limits-and-upgrade-cards.md`, `docs/qa/admin/console-safety-ads-and-release.md`
- Runbook: `docs/runbooks/admin-surfaces.md#what-is-on-admin`
- Help articles: **gap**
- Analytics events: not needed: the pilot has its own events table and daily totals

### Fast mode

Matrix id `fast-mode`, 3 requirement items in 3 catalog features.

- Product requirement: **gap**
- Architecture: `docs/architecture/model-selection.md#plans-auto-and-the-picker-choices`
- Contract: `packages/contracts/types/src/fast-mode.ts`
- Security: not needed: it asks the same provider for a faster tier; the data path does not change
- QA steps: `docs/qa/chat/composer-new-chat.md`, `docs/qa/mobile/chat-composer.md`
- Runbook: not needed: no model in the catalog offers it today
- Help articles: `chat-basics`, `models-and-reasoning`
- Analytics events: **gap**

### Deep Research

Matrix id `deep-research`, 34 requirement items in 10 catalog features.

- Product requirement: `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: `docs/architecture/chat-turn-pipeline.md`, `docs/architecture/background-work-and-events.md#durable-workflows`
- Contract: `packages/contracts/types/src/research.ts`, `apps/web/db/neon/0094_research_reports.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`
- QA steps: `docs/qa/chat/tools-approvals-and-tasks.md`, `docs/qa/mobile/tasks-research-and-reports.md`
- Runbook: `docs/runbooks/provider-outage.md#web-search`
- Help articles: `known-limitations`
- Analytics events: `research_started`, `research_run_finished`, `citation_rendered`

### Council

Matrix id `council`, 10 requirement items in 4 catalog features.

- Product requirement: `docs/specs/council/README.md`
- Architecture: `docs/specs/council/README.md`, `docs/decisions/2026-12-26-council.md`
- Contract: `packages/contracts/cloud-contracts/src/council.ts`, `apps/web/db/neon/0507_council.sql`
- Security: `docs/specs/council/README.md`
- QA steps: `docs/qa/chat/council-setup.md`, `docs/qa/chat/council-run.md`, `docs/qa/mobile/council.md`, `docs/qa/vscode/council.md`
- Runbook: `docs/runbooks/admin-surfaces.md#watching-and-controlling-council`
- Help articles: **gap**
- Analytics events: **gap**

### Study

Matrix id `study`, 35 requirement items in 12 catalog features.

- Product requirement: `docs/product/requirements.md#172-study`
- Architecture: **gap**
- Contract: `packages/contracts/types/src/study.ts`, `apps/web/db/neon/0247_study_sessions.sql`
- Security: **gap**
- QA steps: `docs/qa/library/study-health-finance.md`, `docs/qa/mobile/study-mode.md`, `docs/qa/chat/artifact-editing-decks-and-study.md`
- Runbook: not needed: it runs on the chat path; a failure is handled as a chat failure
- Help articles: **gap**
- Analytics events: **gap**

### Analyze

Matrix id `analyze`, 40 requirement items in 12 catalog features.

- Product requirement: **gap**
- Architecture: **gap**
- Contract: **gap**
- Security: **gap**
- QA steps: **gap**
- Runbook: **gap**
- Help articles: **gap**
- Analytics events: **gap**

### Image generation

Matrix id `image-generation`, 38 requirement items in 13 catalog features.

- Product requirement: `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: `docs/architecture/background-work-and-events.md#the-job-queue`, `docs/architecture/provider-routing.md#enforcement-rules`
- Contract: `packages/contracts/types/src/image-jobs.ts`, `packages/contracts/cloud-contracts/src/managed-media.ts`, `apps/web/db/neon/0226_durable_image_generation_jobs.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`
- QA steps: `docs/qa/chat/images-and-video.md`, `docs/qa/mobile/images-video-camera-and-scan.md`, `docs/qa/cli/commands-projects-artifacts-and-images.md`
- Runbook: `docs/runbooks/free-quota-models.md#free-image-and-video`
- Help articles: `known-limitations`
- Analytics events: **gap**

### Video generation

Matrix id `video-generation`, 37 requirement items in 12 catalog features.

- Product requirement: `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: `docs/architecture/background-work-and-events.md#durable-workflows`, `docs/architecture/provider-routing.md#enforcement-rules`
- Contract: `packages/contracts/types/src/media-jobs.ts`, `packages/contracts/cloud-contracts/src/managed-media.ts`, `apps/web/db/neon/0105_durable_video_generation_jobs.sql`
- Security: **gap**
- QA steps: `docs/qa/chat/images-and-video.md`, `docs/qa/mobile/images-video-camera-and-scan.md`
- Runbook: `docs/runbooks/free-quota-models.md#free-image-and-video`
- Help articles: `known-limitations`
- Analytics events: **gap**

### Voice

Matrix id `voice`, 71 requirement items in 23 catalog features.

- Product requirement: `docs/product/requirements.md#1010-mobile-voice-requirements`, `docs/product/requirements.md#161-general`
- Architecture: `docs/architecture/background-work-and-events.md#the-job-queue`, `docs/architecture/provider-routing.md#enforcement-rules`
- Contract: `packages/contracts/types/src/voice.ts`, `packages/contracts/types/src/live-voices.ts`, `apps/web/db/neon/0260_voice_sessions.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`
- QA steps: `docs/qa/chat/voice-mode.md`, `docs/qa/chat/composer-drafts-queue-and-files.md`, `docs/qa/settings/capabilities-voice-notifications.md`, `docs/qa/mobile/voice.md`
- Runbook: `docs/runbooks/incident-response.md#identity-chat-or-voice-unhealthy-and-any-other-vendor`
- Help articles: `voice`
- Analytics events: `assistant_response`

### Camera

Matrix id `camera`, 6 requirement items in 5 catalog features.

- Product requirement: `docs/product/requirements.md#107-mobile-composer-requirements`
- Architecture: **gap**
- Contract: **gap**
- Security: **gap**
- QA steps: `docs/qa/mobile/images-video-camera-and-scan.md`, `docs/qa/chat/voice-mode.md`, `docs/qa/mobile/settings-notifications-and-permissions.md`
- Runbook: not needed: the phone or the browser runs the camera
- Help articles: **gap**
- Analytics events: **gap**

### Screen sharing

Matrix id `screen-sharing`, 1 requirement items in 1 catalog features.

- Product requirement: **gap**
- Architecture: **gap**
- Contract: `packages/contracts/local-runtime/src/host-bridge.ts`, `packages/contracts/local-runtime/src/desktop-privacy.ts`
- Security: **gap**
- QA steps: `docs/qa/desktop/menu-bar-symbol-and-global-keys.md`, `docs/qa/desktop/desktop-settings.md`
- Runbook: not needed: the desktop app takes the picture on the person's computer
- Help articles: **gap**
- Analytics events: **gap**

### Connectors

Matrix id `connectors`, 79 requirement items in 23 catalog features.

- Product requirement: `docs/product/requirements.md#167-connectors`, `docs/product/requirements.md#19-connectors-mcp-plugins-and-skills`
- Architecture: `docs/architecture/extensions.md#connectors`
- Contract: `packages/contracts/cloud-contracts/src/connectors.ts`, `packages/contracts/types/src/connector-release.ts`, `apps/web/db/neon/0097_connector_oauth_broker.sql`
- Security: `docs/security/security.md#12-what-managed-cloud-can-actually-connect`, `docs/security/security.md#2-connector-oauth-scope-ceilings`, `docs/security/threat-model.md#mcp-servers-connectors-skills-and-plugins`
- QA steps: `docs/qa/plugins/connectors.md`, `docs/qa/mobile/connectors.md`
- Runbook: `docs/runbooks/connector-oauth-apps.md`
- Help articles: `connectors-and-mcp`, `tool-approvals`
- Analytics events: `connector_connected`

### Google account limit before verification

Matrix id `connector-google-account-gate`, 2 requirement items in 1 catalog features.

- Product requirement: **gap**
- Architecture: `docs/compliance/connector-oauth-verification.md#n13-gmail-is-offered-before-google-verifies-the-app-behind-a-limit-on-new-google-accounts`
- Contract: **gap**
- Security: **gap**
- QA steps: **gap**
- Runbook: `docs/runbooks/connector-oauth-apps.md#google-account-limit-before-verification`
- Help articles: `connectors-and-mcp`
- Analytics events: not needed: a temporary limit that ends when Google verifies the app

### Skills

Matrix id `skills`, 36 requirement items in 12 catalog features.

- Product requirement: `docs/product/requirements.md#19-connectors-mcp-plugins-and-skills`
- Architecture: `docs/architecture/extensions.md#skills`
- Contract: `packages/contracts/cloud-contracts/src/skills.ts`, `apps/web/db/neon/0157_user_skills.sql`
- Security: `docs/security/threat-model.md#mcp-servers-connectors-skills-and-plugins`
- QA steps: `docs/qa/plugins/plugins-and-skills.md`, `docs/qa/mobile/plugins-and-skills.md`
- Runbook: not needed: our own skills are files in the repository and go out with a release
- Help articles: `skills`
- Analytics events: `skill_installed`

### Plugins

Matrix id `plugins`, 40 requirement items in 11 catalog features.

- Product requirement: `docs/product/requirements.md#19-connectors-mcp-plugins-and-skills`
- Architecture: `docs/architecture/extensions.md#plugins`
- Contract: `packages/contracts/cloud-contracts/src/plugin-packages.ts`, `packages/contracts/cloud-contracts/src/plugin-directory.ts`, `apps/web/db/neon/0109_web_plugin_installations.sql`
- Security: `docs/security/threat-model.md#mcp-servers-connectors-skills-and-plugins`
- QA steps: `docs/qa/plugins/plugins-and-skills.md`, `docs/qa/mobile/plugins-and-skills.md`, `docs/qa/cli/commands-models-and-plugins.md`, `docs/qa/admin/console-safety-ads-and-release.md`
- Runbook: **gap**
- Help articles: **gap**
- Analytics events: `plugin_installed`

### MCP

Matrix id `mcp`, 28 requirement items in 10 catalog features.

- Product requirement: `docs/product/requirements.md#19-connectors-mcp-plugins-and-skills`, `docs/product/requirements.md#1610-extensions`, `docs/specs/mcp-runtime-upgrade/README.md`
- Architecture: `docs/architecture/extensions.md#mcp`
- Contract: `packages/contracts/cloud-contracts/src/mcp-background-tasks.ts`, `crates/agiworkforce-protocol/src/mcp.rs`, `apps/web/db/neon/0250_organization_mcp_servers.sql`
- Security: `docs/security/threat-model.md#mcp-servers-connectors-skills-and-plugins`, `docs/security/security.md#12-what-managed-cloud-can-actually-connect`
- QA steps: `docs/qa/desktop/desktop-settings.md`, `docs/qa/cli/commands-tools-and-rules.md`, `docs/qa/workspace/console-data-models-and-spend.md`
- Runbook: **gap**
- Help articles: `mcp-connections`
- Analytics events: **gap**

### Tool approvals

Matrix id `approvals`, 32 requirement items in 11 catalog features.

- Product requirement: `docs/product/requirements.md#97-approvals`
- Architecture: `docs/architecture/agent-runtime.md#waiting-for-a-person`
- Contract: `packages/contracts/types/src/tool-approval-policy.ts`, `packages/contracts/cloud-contracts/src/tool-approval-resume.ts`, `apps/web/db/neon/0062_cloud_agent_approval_checkpoints.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`, `docs/security/security.md#11d-agent-approval-level-and-exact-action-consent`
- QA steps: `docs/qa/chat/tools-approvals-and-tasks.md`, `docs/qa/mobile/settings-capabilities-and-approvals.md`, `docs/qa/vscode/approvals-and-panels.md`, `docs/qa/chrome/page-control-and-approvals.md`, `docs/qa/cli/commands-tools-and-rules.md`
- Runbook: not needed: the person answers each question; an operator never does
- Help articles: `tool-approvals`
- Analytics events: **gap**

### Connected apps in artifacts

Matrix id `artifact_connectors`, 1 requirement items in 1 catalog features.

- Product requirement: **gap**
- Architecture: **gap**
- Contract: `packages/contracts/cloud-contracts/src/artifact-runtime.ts`
- Security: `docs/security/security.md#6-closed-reviews`
- QA steps: `docs/qa/chat/shared-artifacts-and-gallery.md`
- Runbook: **gap**
- Help articles: **gap**
- Analytics events: **gap**

### Code sessions

Matrix id `code-sessions`, 124 requirement items in 37 catalog features.

- Product requirement: `docs/specs/agi-code-cloud-parity/spec.md`, `docs/product/requirements.md#12-desktop-requirements`, `docs/product/requirements.md#13-cli-requirements`, `docs/product/requirements.md#168-agi-code`
- Architecture: `docs/architecture/agi-code.md`
- Contract: `packages/contracts/cloud-contracts/src/cloud-code-sessions.ts`, `packages/contracts/local-runtime/src/developer-sessions.ts`, `apps/web/db/neon/0075_cloud_code_sessions.sql`
- Security: `docs/security/security.md#16-sandbox-limits`, `docs/security/threat-model.md#cloud-sandboxes-and-artifacts`, `docs/security/threat-model.md#cli-vs-code-and-desktop`
- QA steps: `docs/qa/code/web-code-home-and-session.md`, `docs/qa/code/local-code-in-desktop-sessions.md`, `docs/qa/mobile/cloud-code.md`, `docs/qa/cli/commands-sessions-and-background.md`, `docs/qa/vscode/commands-sessions-and-context.md`
- Runbook: `docs/runbooks/provider-outage.md#code-sandboxes-e2b`
- Help articles: `custom-instructions`
- Analytics events: **gap**

### AGI Code window

Matrix id `agi-code-window`, 0 requirement items in 0 catalog features.

- Product requirement: `docs/product/requirements.md#12-desktop-requirements`
- Architecture: `docs/architecture/desktop.md#agi-code-view`, `docs/architecture/agi-code.md`
- Contract: `packages/contracts/local-runtime/src/agi-code.ts`
- Security: `docs/architecture/desktop.md#trust-boundary`
- QA steps: `docs/qa/desktop/windows-tabs-and-panes.md`, `docs/qa/agi-code/first-run-and-pairing.md`, `docs/qa/agi-code/composer.md`, `docs/qa/agi-code/thread-timeline.md`
- Runbook: **gap**
- Help articles: **gap**
- Analytics events: **gap**

### Repository context

Matrix id `repo-context`, 32 requirement items in 13 catalog features.

- Product requirement: `docs/product/requirements.md#13-cli-requirements`, `docs/product/requirements.md#15-vs-code-extension-requirements`
- Architecture: `docs/architecture/memory-and-context.md#on-the-device-the-local-engine`, `docs/architecture/agi-code.md`
- Contract: `packages/contracts/types/src/context.ts`, `packages/contracts/local-runtime/src/workspace.ts`
- Security: `docs/security/threat-model.md#cli-vs-code-and-desktop`
- QA steps: `docs/qa/vscode/commands-sessions-and-context.md`, `docs/qa/code/web-code-home-and-session.md`, `docs/qa/code/local-code-in-desktop-sessions.md`
- Runbook: not needed: it reads the folder the person opened
- Help articles: `custom-instructions`
- Analytics events: **gap**

### Terminal

Matrix id `terminal`, 9 requirement items in 6 catalog features.

- Product requirement: `docs/specs/desktop-parity/spec.md#requirements`, `docs/product/requirements.md#13-cli-requirements`, `docs/product/requirements.md#15-vs-code-extension-requirements`
- Architecture: `docs/architecture/desktop-local-runtime.md`
- Contract: `crates/agiworkforce-protocol/src/workspace_terminal.rs`, `packages/contracts/local-runtime/src/shell.ts`
- Security: `docs/security/security.md#16b-local-command-sandbox`, `docs/security/threat-model.md#cli-vs-code-and-desktop`
- QA steps: `docs/qa/code/local-code-in-desktop-panes.md`, `docs/qa/desktop/permissions-computer-use-and-dialogs.md`, `docs/qa/vscode/commands-editing-and-review.md`
- Runbook: not needed: it runs on the person's own computer
- Help articles: **gap**
- Analytics events: **gap**

### Git

Matrix id `git`, 11 requirement items in 6 catalog features.

- Product requirement: `docs/product/requirements.md#168-agi-code`, `docs/product/requirements.md#13-cli-requirements`
- Architecture: `docs/architecture/desktop-local-runtime.md`
- Contract: `packages/contracts/local-runtime/src/developer-sessions.ts`
- Security: `docs/security/security.md#16b-local-command-sandbox`
- QA steps: `docs/qa/code/web-code-changes-and-share.md`, `docs/qa/code/local-code-in-desktop-panes.md`, `docs/qa/vscode/commands-editing-and-review.md`
- Runbook: not needed: it runs where the checkout is; an operator holds none
- Help articles: **gap**
- Analytics events: **gap**

### Diffs

Matrix id `diffs`, 4 requirement items in 4 catalog features.

- Product requirement: `docs/product/requirements.md#15-vs-code-extension-requirements`
- Architecture: **gap**
- Contract: `packages/contracts/types/src/tool-request-diff.ts`, `packages/contracts/types/src/remote-code.ts`
- Security: not needed: it shows a change; the approval before the change is the control
- QA steps: `docs/qa/code/web-code-changes-and-share.md`, `docs/qa/code/local-code-in-desktop-panes.md`, `docs/qa/vscode/commands-editing-and-review.md`, `docs/qa/mobile/cloud-code.md`
- Runbook: not needed: a view of changes; there is nothing to operate
- Help articles: **gap**
- Analytics events: `code_suggestion_resolved`

### Browser verification

Matrix id `browser-verification`, 32 requirement items in 12 catalog features.

- Product requirement: `docs/product/requirements.md#214-browser-and-computer-use`, `docs/product/requirements.md#14-chrome-extension-requirements`
- Architecture: `docs/architecture/desktop-local-runtime.md`, `docs/architecture/agent-runtime.md#the-engines`
- Contract: `packages/contracts/types/src/browser-session.ts`, `packages/contracts/local-runtime/src/browser-bridge.ts`, `packages/contracts/types/src/automation-outcome.ts`
- Security: `apps/extension/docs/threat-model.md#browser-automation-and-computer-use`, `docs/security/security.md#14-chrome-extension-computer-use`
- QA steps: `docs/qa/chrome/page-control-and-approvals.md`, `docs/qa/code/local-code-in-desktop-panes.md`, `docs/qa/desktop/desktop-settings.md`
- Runbook: not needed: it runs in the person's own browser
- Help articles: `chrome-extension`
- Analytics events: `browser_action_finished`

### Cloud tasks

Matrix id `cloud-tasks`, 7 requirement items in 6 catalog features.

- Product requirement: `docs/product/requirements.md#20-scheduled-tasks-dispatch-and-automations`
- Architecture: `docs/architecture/agent-runtime.md`, `docs/architecture/background-work-and-events.md#durable-workflows`
- Contract: `packages/contracts/cloud-contracts/src/cloud-agent-runs.ts`, `apps/web/db/neon/0061_cloud_agent_runs.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`, `docs/security/security.md#16-sandbox-limits`
- QA steps: `docs/qa/chat/chats-list-and-conversation-menu.md`, `docs/qa/mobile/tasks-research-and-reports.md`, `docs/qa/vscode/commands-cloud-work.md`, `docs/qa/cli/commands-schedules-marketplaces-and-code.md`
- Runbook: `docs/runbooks/provider-outage.md#code-sandboxes-e2b`
- Help articles: **gap**
- Analytics events: `work_run_finished`

### Local runtime

Matrix id `local-runtime`, 1 requirement items in 1 catalog features.

- Product requirement: `docs/product/requirements.md#71-local-mode`, `docs/product/requirements.md#13-cli-requirements`
- Architecture: `docs/architecture/agi-code.md#how-they-connect`, `docs/architecture/agent-runtime.md#one-local-task`
- Contract: `crates/agiworkforce-protocol/src/developer_session.rs`, `packages/contracts/local-runtime/src/developer-sessions.ts`, `packages/contracts/types/src/developer-session-versioning.ts`
- Security: `docs/architecture/trust-boundaries.md`, `docs/security/threat-model.md#ways-in`
- QA steps: `docs/qa/code/local-code-in-desktop-sessions.md`, `docs/qa/cli/install-sign-in-and-chat.md`, `docs/qa/vscode/chat-view.md`
- Runbook: not needed: it runs on the person's own computer
- Help articles: **gap**
- Analytics events: not needed: Local and own-key work sends no product event by design

### BYOK

Matrix id `byok`, 3 requirement items in 2 catalog features.

- Product requirement: `docs/product/requirements.md#72-byok-mode`, `docs/product/requirements.md#212-byok-privacy`
- Architecture: `docs/architecture/byok-provider-strategy.md`, `docs/architecture/trust-boundaries.md`
- Contract: `packages/contracts/types/src/trust-mode-contract.ts`
- Security: `docs/architecture/trust-boundaries.md`, `docs/security/secrets-and-encryption.md#on-the-persons-device`
- QA steps: `docs/qa/cli/install-sign-in-and-chat.md`, `docs/qa/cli/flags-and-one-shot-runs.md`, `docs/qa/cli/slash-commands.md`
- Runbook: not needed: the request goes to the person's own provider, not to us
- Help articles: `account-security`, `byok-provider-keys`, `getting-started`, `local-mode`
- Analytics events: not needed: Local and own-key work sends no product event by design

### Global voice

Matrix id `global-voice`, 3 requirement items in 3 catalog features.

- Product requirement: `docs/specs/desktop-global-voice/spec.md`
- Architecture: `docs/architecture/desktop.md#voice-and-computer-control-target`
- Contract: `packages/contracts/local-runtime/src/host-bridge.ts`
- Security: **gap**
- QA steps: `docs/qa/desktop/menu-bar-symbol-and-global-keys.md`
- Runbook: not needed: a shortcut on the person's own computer
- Help articles: **gap**
- Analytics events: **gap**

### Computer use

Matrix id `computer-use`, 29 requirement items in 2 catalog features.

- Product requirement: `docs/product/requirements.md#214-browser-and-computer-use`
- Architecture: `docs/architecture/agent-runtime.md#where-actions-happen`, `docs/architecture/desktop-local-runtime.md`
- Contract: `packages/contracts/local-runtime/src/computer-use.ts`, `packages/contracts/local-runtime/src/device-steps.ts`, `packages/contracts/types/src/automation-outcome.ts`
- Security: `docs/security/security.md#14-chrome-extension-computer-use`, `docs/architecture/desktop-local-runtime.md#the-security-model`, `apps/extension/docs/threat-model.md#browser-automation-and-computer-use`
- QA steps: `docs/qa/desktop/permissions-computer-use-and-dialogs.md`, `docs/qa/desktop/desktop-settings.md`, `docs/qa/chrome/page-control-and-approvals.md`
- Runbook: not needed: it runs on the person's own computer or browser
- Help articles: **gap**
- Analytics events: `remote_action_finished`, `browser_action_finished`

### Filesystem

Matrix id `filesystem`, 2 requirement items in 1 catalog features.

- Product requirement: `docs/product/requirements.md#1610-extensions`, `docs/product/requirements.md#12-desktop-requirements`
- Architecture: `docs/architecture/desktop-local-runtime.md`
- Contract: `packages/contracts/local-runtime/src/filesystem.ts`, `packages/contracts/local-runtime/src/path-safety.ts`, `crates/agiworkforce-protocol/src/workspace_files.rs`
- Security: `docs/architecture/desktop-local-runtime.md#the-security-model`, `docs/security/threat-model.md#cli-vs-code-and-desktop`
- QA steps: `docs/qa/desktop/permissions-computer-use-and-dialogs.md`, `docs/qa/code/local-code-in-desktop-panes.md`
- Runbook: not needed: it reads and writes on the person's own computer
- Help articles: **gap**
- Analytics events: **gap**

### Updater

Matrix id `updater`, 6 requirement items in 5 catalog features.

- Product requirement: `docs/product/experience-contract.md#152-surface-delivery`
- Architecture: `docs/architecture/release-architecture.md#1-deployable-components`
- Contract: **gap**
- Security: `docs/security/security.md#cli-release-signing-key-custody`, `docs/security/threat-model.md#supply-chain-and-releases`
- QA steps: `docs/qa/desktop/first-start-sign-in-and-updates.md`, `docs/qa/cli/install-sign-in-and-chat.md`
- Runbook: `docs/runbooks/desktop-electron-macos-release.md`, `docs/runbooks/cli-release.md`
- Help articles: `install-the-cli`
- Analytics events: **gap**

### Scheduled tasks

Matrix id `schedules`, 4 requirement items in 3 catalog features.

- Product requirement: `docs/product/requirements.md#20-scheduled-tasks-dispatch-and-automations`
- Architecture: `docs/architecture/agent-runtime.md#background-and-scheduled-work`, `docs/architecture/background-work-and-events.md#scheduled-jobs`
- Contract: `packages/contracts/cloud-contracts/src/schedules.ts`, `packages/contracts/local-runtime/src/local-routines.ts`, `apps/web/db/neon/0009_scheduling.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`
- QA steps: `docs/qa/schedules/schedules-list-and-form.md`, `docs/qa/schedules/triggers-and-local-routines.md`, `docs/qa/mobile/schedules-and-reminders.md`, `docs/qa/cli/commands-schedules-marketplaces-and-code.md`, `docs/qa/vscode/commands-cloud-work.md`
- Runbook: `docs/runbooks/pre-launch-cost-posture.md#the-20-jobs`
- Help articles: **gap**
- Analytics events: **gap**

### Agents

Matrix id `agents`, 2 requirement items in 2 catalog features.

- Product requirement: `docs/specs/agi-agents/README.md#1-requirements`
- Architecture: `docs/architecture/agent-runtime.md#using-this-for-specialised-ai-employees`, `docs/architecture/memory-and-context.md#agent-memory`
- Contract: `packages/contracts/cloud-contracts/src/agents.ts`, `packages/contracts/cloud-contracts/src/agent-catalog.ts`, `apps/web/db/neon/0370_user_agents.sql`
- Security: `docs/security/security.md#11d-agent-approval-level-and-exact-action-consent`, `docs/security/security.md#11e-cloud-computer-safety-plane`
- QA steps: `docs/qa/agents/agents.md`, `docs/qa/agents/files-schedules-and-chat.md`, `docs/qa/mobile/agents-and-sites.md`
- Runbook: **gap**
- Help articles: `memory`
- Analytics events: **gap**

### Hooks

Matrix id `hooks`, 2 requirement items in 2 catalog features.

- Product requirement: `docs/product/requirements.md#1611-developer`, `docs/product/requirements.md#13-cli-requirements`
- Architecture: `docs/architecture/extensions.md#hooks`
- Contract: `crates/agiworkforce-protocol/src/developer_session.rs`
- Security: `docs/security/threat-model.md#cli-vs-code-and-desktop`, `docs/security/security.md#16b-local-command-sandbox`
- QA steps: `docs/qa/cli/commands-tools-and-rules.md`
- Runbook: not needed: a hook is a program on the person's own computer
- Help articles: **gap**
- Analytics events: **gap**

### Remote control

Matrix id `remote-control`, 4 requirement items in 2 catalog features.

- Product requirement: `docs/product/requirements.md#168-agi-code`, `docs/product/requirements.md#20-scheduled-tasks-dispatch-and-automations`
- Architecture: `docs/architecture/remote-control.md`
- Contract: `packages/contracts/types/src/remote-code.ts`, `packages/contracts/types/src/pairing.ts`, `packages/contracts/types/src/remote-control-release.ts`
- Security: `docs/security/threat-model.md#browser-extension-phone-and-remote-control`, `docs/architecture/remote-control.md#where-authority-actually-lives`
- QA steps: `docs/qa/mobile/remote-control-companion.md`, `docs/qa/desktop/desktop-settings.md`
- Runbook: **gap**
- Help articles: **gap**
- Analytics events: `remote_session_started`

### Event triggers

Matrix id `event-triggers`, 4 requirement items in 1 catalog features.

- Product requirement: `docs/product/requirements.md#20-scheduled-tasks-dispatch-and-automations`
- Architecture: `docs/architecture/background-work-and-events.md#events`, `docs/architecture/agent-runtime.md#background-and-scheduled-work`
- Contract: `packages/contracts/cloud-contracts/src/triggers.ts`, `apps/web/db/neon/0210_event_triggers.sql`
- Security: `docs/security/security.md#11-managed-cloud-default-tool-authority`, `docs/security/threat-model.md#ways-in`
- QA steps: `docs/qa/schedules/triggers-and-local-routines.md`, `docs/qa/mobile/schedule-triggers.md`, `docs/qa/cli/commands-tools-and-rules.md`
- Runbook: `docs/runbooks/connector-oauth-apps.md`
- Help articles: `schedules-and-triggers`
- Analytics events: **gap**

### SSO

Matrix id `sso`, 2 requirement items in 1 catalog features.

- Product requirement: `docs/product/enterprise-readiness.md#11-identity-sso-scim-domains-sign-in-policy`
- Architecture: `docs/architecture/auth-and-authorization.md`
- Contract: `packages/contracts/types/src/sso-release.ts`, `apps/web/db/neon/0076_enterprise_control_plane_tables.sql`
- Security: **gap**
- QA steps: `docs/qa/workspace/team-section.md`, `docs/qa/workspace/console-people-and-policy.md`
- Runbook: `docs/compliance/enterprise-operations.md#5-single-sign-on-and-directory-setup`
- Help articles: `known-limitations`, `workspace-roles-and-groups`
- Analytics events: not needed: the audit trail records sign-ins and connection changes

### Policy effects

Matrix id `policy-effects`, 9 requirement items in 6 catalog features.

- Product requirement: `docs/product/enterprise-readiness.md#13-admin-controls-and-policy`, `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: `docs/compliance/enterprise-operations.md#7-policy-reference`, `docs/architecture/administration.md#what-a-customer-administers`
- Contract: `packages/contracts/types/src/enterprise/workspace-controls.ts`, `apps/web/db/neon/0201_workspace_policy_layers_and_revisions.sql`
- Security: `docs/security/security.md#16-sandbox-limits`
- QA steps: `docs/qa/workspace/console-people-and-policy.md`
- Runbook: `docs/runbooks/organization-policy-lockout.md`
- Help articles: `enterprise-security`, `managed-settings`, `workspace-administration`, `workspace-policy`
- Analytics events: not needed: the workspace audit trail records every policy change

### Model restrictions

Matrix id `model-restrictions`, 3 requirement items in 3 catalog features.

- Product requirement: `docs/product/enterprise-readiness.md#13-admin-controls-and-policy`, `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: `docs/architecture/provider-routing.md#model-identity-and-serving-routes`
- Contract: `packages/contracts/types/src/enterprise/workspace-controls.ts`, `apps/web/db/neon/0139_organization_model_policy.sql`
- Security: `docs/architecture/trust-boundaries.md#what-a-model-provider-may-keep-or-train-on`
- QA steps: `docs/qa/workspace/console-data-models-and-spend.md`
- Runbook: not needed: the customer's own administrator sets it in the console
- Help articles: `workspace-administration`, `workspace-policy`
- Analytics events: not needed: the workspace audit trail records every policy change

### Connector restrictions

Matrix id `connector-restrictions`, 1 requirement items in 1 catalog features.

- Product requirement: `docs/product/enterprise-readiness.md#13-admin-controls-and-policy`, `docs/product/requirements.md#167-connectors`, `docs/product/requirements.md#19-connectors-mcp-plugins-and-skills`
- Architecture: `docs/compliance/enterprise-operations.md#8-connector-governance`
- Contract: `apps/web/db/neon/0141_organization_connector_policy.sql`
- Security: **gap**
- QA steps: `docs/qa/workspace/console-data-models-and-spend.md`
- Runbook: not needed: the customer's own administrator sets it in the console
- Help articles: **gap**
- Analytics events: not needed: the workspace audit trail records every policy change

### Sharing restrictions

Matrix id `sharing-restrictions`, 2 requirement items in 1 catalog features.

- Product requirement: `docs/product/experience-contract.md#161-web-workflow-acceptance-criteria`
- Architecture: **gap**
- Contract: `packages/contracts/cloud-contracts/src/conversation-shares.ts`, `apps/web/db/neon/0140_external_sharing_policy.sql`
- Security: **gap**
- QA steps: `docs/qa/workspace/console-people-and-policy.md`, `docs/qa/chat/share-and-continue.md`, `docs/qa/projects/project-sharing.md`
- Runbook: not needed: the customer's own administrator sets it in the console
- Help articles: **gap**
- Analytics events: not needed: the workspace audit trail records every policy change

### Audit visibility

Matrix id `audit-visibility`, 2 requirement items in 1 catalog features.

- Product requirement: `docs/product/enterprise-readiness.md#14-audit-logs-and-siem-export`
- Architecture: `docs/architecture/administration.md#the-audit-record`, `docs/compliance/siem-event-schema.md`
- Contract: `packages/contracts/types/src/audit.ts`, `apps/web/public/openapi.json`, `apps/web/db/neon/0076_enterprise_control_plane_tables.sql`
- Security: `docs/security/threat-model.md#administration-and-staff`
- QA steps: `docs/qa/workspace/console-people-and-policy.md`
- Runbook: `docs/runbooks/incident-communication.md#audit-continuity`, `docs/runbooks/break-glass-production-access.md#what-is-recorded-and-what-a-customer-can-check`
- Help articles: `enterprise-security`, `workspace-administration`
- Analytics events: not needed: it is itself the record that the product events are read from

### Managed-compute restrictions

Matrix id `managed-compute-restrictions`, 5 requirement items in 3 catalog features.

- Product requirement: `docs/product/enterprise-readiness.md#13-admin-controls-and-policy`
- Architecture: `docs/compliance/enterprise-operations.md#7-policy-reference`
- Contract: `packages/contracts/types/src/enterprise/workspace-controls.ts`, `apps/web/db/neon/0076_enterprise_control_plane_tables.sql`
- Security: `docs/security/security.md#16-sandbox-limits`
- QA steps: `docs/qa/workspace/console-people-and-policy.md`
- Runbook: not needed: the customer's own administrator sets it in the console
- Help articles: `enterprise-security`, `managed-settings`, `workspace-administration`, `workspace-policy`
- Analytics events: not needed: the workspace audit trail records every policy change

### Administration

Matrix id `admin`, 42 requirement items in 13 catalog features.

- Product requirement: `docs/specs/ceo-dashboard/README.md`, `docs/specs/ceo-dashboard/staff-roles.md`
- Architecture: `docs/architecture/administration.md`, `docs/compliance/enterprise-operations.md#1-administration-matrix`
- Contract: `packages/contracts/cloud-contracts/src/staff-console.ts`, `apps/web/db/neon/0200_organization_permission_grid.sql`, `apps/web/db/neon/0470_staff_roles.sql`
- Security: `docs/security/threat-model.md#administration-and-staff`
- QA steps: `docs/qa/admin/console-people-and-money.md`, `docs/qa/admin/console-costs-and-operations.md`, `docs/qa/admin/console-service-and-safety.md`, `docs/qa/admin/console-safety-ads-and-release.md`, `docs/qa/workspace/team-section.md`, `docs/qa/workspace/console-usage-keys-and-billing.md`, `docs/qa/mobile/settings-workspace.md`
- Runbook: `docs/runbooks/admin-surfaces.md`, `docs/runbooks/break-glass-production-access.md`
- Help articles: `enterprise-security`, `known-limitations`, `managed-settings`, `workspace-administration`, `workspace-policy`, `workspace-roles-and-groups`
- Analytics events: not needed: the audit trail records every administrative change

### Operator route override (staff routing control)

Matrix id `operator-route-override`, 1 requirement items in 1 catalog features.

- Product requirement: `docs/specs/ceo-dashboard/runtime-routing.md`
- Architecture: `docs/architecture/provider-routing.md#changing-the-route-at-run-time`, `docs/architecture/administration.md#models-providers-and-routes`
- Contract: `apps/web/db/neon/0211_feature_flag_targeting.sql`
- Security: `docs/security/threat-model.md#administration-and-staff`
- QA steps: `docs/qa/admin/console-service-and-safety.md`
- Runbook: `docs/runbooks/provider-outage.md#the-switches`
- Help articles: `models-and-reasoning`, `providers-and-models`
- Analytics events: not needed: the audit trail records every route change
