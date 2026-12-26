# Product Suite

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

## Thesis

AGI Workforce is an OpenAI/Anthropic-style application suite, not just a chat app and not just a CLI. The product baseline is Anthropic/OpenAI application parity across Web, Desktop, Mobile, CLI, VS Code, Chrome, shared engines, and managed compute, which runs cloud coding sessions and code execution in sandboxes.

AGI does not try to be the next frontier-model lab. It tries to be the application layer users choose because it gives them Claude/ChatGPT-style workflows with local-first privacy, their own provider key, multi-provider routing, and privacy-controlled managed compute.

## Differentiation

- Local-first privacy: local chats do not silently leave the device.
- Your key: a person's own provider key is a separate trust boundary. People read
  "Your key"; code, stored values and legal documents say BYOK (D-2026-12-24-09).
- Multi-provider routing: AGI-owned provider adapters, not one model family.
- Privacy-controlled managed compute: Free is open to every signed-in account
  with no end date (D-2026-12-01-01). Paid upgrades on Web remain
  waitlist/access-code gated. Mobile v1 sells nothing in the app
  (`nativePurchases: false`); when store purchase is turned on it has no
  waitlist or access code (owner decision 2026-10-19). Billing, fraud, refund, chargeback, quota, and
  provider-term controls keep pace with Free usage and gate self-serve paid
  acquisition. Credits bought without a plan (D-2026-12-24-06) are implemented on
  main, switched off and awaiting migration 0488; `docs/architecture/credits.md`
  owns them.
- Six-surface continuity: Web, Desktop, Mobile, CLI, VS Code, and Chrome share contracts while keeping the right sync boundary.

## Surfaces

| Surface | Current role                                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web     | Account, projects, synced app chats, artifacts, admin, Free managed access, and the waitlist/access-code-gated paid acquisition owner.                                         |
| Desktop | Account-synced Cloud shell plus AGI Code on the shared host-owned developer runtime; approved folders, device tools, artifacts, computer/voice control, and desktop approvals. |
| Mobile  | Unpublished client with small on-device Local LLM work in the codebase, Cloud chat, preview/share, and Desktop/local-host steering planned for release.                        |
| CLI     | Developer agent surface and the engine of every local coding session. Workspace/session scoped by default.                                                                     |
| VS Code | IDE-native developer assistant. Workspace scoped unless explicit handoff is built.                                                                                             |
| Chrome  | Cloud-only browser assistant, page context, extension/native-host bridge, and automatic account continuity for provenance-eligible Managed Cloud chats.                        |

## Suite Requirements

Every surface must expose the same product contract even when the native implementation differs.

| Surface | Must ship before broad launch                                                                                                                                                                 | Must not do                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | Synced app chats, projects, artifacts, account/admin, Neon-backed subscription/entitlement state, generated-file preview/download.                                                            | Expose BYOK/free env-key chat or pretend Local compute is available in-browser without a connected host.                                        |
| Desktop | Managed-cloud chat, the CLI/VS Code-compatible local developer-session host, approved local files, generated-file manifests, computer/voice-use approvals, and explicit cross-domain handoff. | Merge Cloud chats with local developer sessions implicitly, sync local secrets, or maintain a private copy of shared sessions/tools/auth/files. |
| Mobile  | Small Local LLM default, Free Cloud after sign-in, preview/share generated files received from Desktop or managed compute, clear privacy labels.                                              | Expose Mobile BYOK in v1 or make heavy PDF/PPTX/DOCX generation the first local mobile compute battle.                                          |
| CLI     | Developer sessions, workspace-scoped tools, MCP/skills/hooks/plugins/subagents, privacy-mode commands, reproducible session/fork/replay contracts.                                            | Sync developer work into app chats without explicit handoff.                                                                                    |
| VS Code | IDE chat participant/sidebar, workspace context, provider labels, tier/usage source, Desktop bridge, safe command execution.                                                                  | Trust workspace settings for tier/API endpoint/security-sensitive config.                                                                       |
| Chrome  | Browser context assistant, page-action approvals, native-host bridge, connector import, explicit page data boundary, and automatic mirroring of eligible Managed Cloud conversations.         | Sync browser task state or unknown/Local/BYOK content into the account conversation store.                                                      |

## Trust Modes

| Place a model runs | Meaning                                                                                                         | Rule                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local              | Runs on local device/local host.                                                                                | Never silently routes to BYOK or managed cloud.                                                                                                                                         |
| Your key           | Uses the user's provider key directly. BYOK in code.                                                            | Requires explicit provider label, consent, and payload preview when crossing from Local.                                                                                                |
| Cloud              | Uses AGI-managed provider access or hosted compute.                                                             | Free is open to every signed-in account (D-2026-12-01-01); paid acquisition is waitlist/access-code gated. `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident-response kill-switch only. |
| Your plan          | Planned, for AGI Code on Desktop only: the maker's own agent, on a plan the person already pays that maker for. | Decided (D-2026-12-24-03), not built. AGI never holds that maker's password or token, and nothing moves a session to or from it unless the person chooses.                              |

Surface UI must source trust-boundary labels and descriptions from `@agiworkforce/types`
suite contracts (`PRIVACY_MODE_DISPLAY` in `packages/contracts/types/src/suite-contracts.ts`) instead of hardcoding
new wording for Local, Your key or Cloud.

Local to BYOK is a fork, not a mode flip. The original Local thread remains Local forever.

## Sync Boundary

One account and effective subscription/entitlement span the suite; surfaces do
not sell or maintain independent product memberships. Normal app chat, memory,
projects, Cloud files/artifacts, connected tools/apps, OAuth connection
metadata, settings, and personalization sync across Web, Mobile Cloud, Desktop
Cloud, and eligible Chrome Managed Cloud. Chrome keeps
its local store authoritative but automatically mirrors a
conversation into the same account store when every turn carries Managed Cloud
provenance. Unknown-provenance or Local/BYOK-mixed Chrome conversations stay
browser-local.

AGI Code covers four programs, and `docs/architecture/agi-code.md` says which is
which. The CLI, VS Code and the local sessions of the Desktop Code tab use one
host-owned developer runtime for local sessions, tools/extensions, permissions, approved repositories/files, and
credential references. They stay local/workspace/task scoped unless the user
explicitly hands off selected, redacted context into a synced app chat.

The code differs from that last rule in one case: a session of that runtime on a
Cloud model is copied into the account's chat history after each turn. Whether
the rule or the code should change is open question 75 in
`audit/decisions/open-questions.md`. Local and Your key sessions are not copied.

## Current Product Direction

- Build Anthropic/OpenAI application parity as the starting point.
- Keep Local and Your key useful without requiring users to pay AGI.
- Managed Free is open to every account (D-2026-12-01-01); paid upgrades remain
  waitlist/access-code gated until the founder opens acquisition. Ledgering and
  abuse controls keep pace with Free usage; billing readiness gates paid launch.
- Chat, projects, memory, files/artifacts, search, connected apps, privacy
  controls, and direct-answer-to-work escalation follow the September 21
  ecosystem baseline in
  `docs/research/chatgpt-claude-ecosystem-delta-2026-09-21.md`.
- Individual plans are Free, Premium, Max and Ultra; Basic was removed
  (D-2026-12-24-05).
- Treat enterprise admin, audit, policy, SSO/SCIM, and managed-credit controls as required before broad managed compute.
- Prefer fewer, clearer current docs over many long competing specs.

## Not Current

Historical PRD, roadmap, pricing, and strategy docs were removed with the old archive folder of `docs/` on 2026-06-28 and are retrievable only from git history. Nothing historical overrides this folder, `PLAN.md`, or `docs/decisions/README.md`.
