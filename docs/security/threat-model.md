# Threat model

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

This document says what we protect, who might attack it, where trust changes hands, and which control
stands at each of those points. Read it before you review a change to authentication, tools, connectors,
network access, sandboxes, updates or administration, and add to it when a change opens a new way in.

It is a map, not a second copy. The details belong to their owners:

| Subject                                                     | Owner                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| What the agent may do, step by step, and the sandbox limits | [security.md](security.md) section 1                                   |
| Which app offers Local, Your key and Cloud                  | [trust-boundaries.md](../architecture/trust-boundaries.md)             |
| Secrets and encryption                                      | [secrets-and-encryption.md](secrets-and-encryption.md)                 |
| The Chrome extension, in full                               | `apps/extension/docs/threat-model.md`                                  |
| The AGI Code window in the desktop app                      | [desktop.md](../architecture/desktop.md#agi-code-view)                 |
| Sign-in, sessions, roles and tenant isolation               | [auth-and-authorization.md](../architecture/auth-and-authorization.md) |
| A reported or found weakness                                | [vulnerability-management.md](vulnerability-management.md)             |
| The product improvement engine, in full                     | [its specification](../specs/product-improvement-engine/README.md)     |
| Weaknesses that are open now                                | `audit/registers/known-flaws.md`, named here by ID only                |

## Method and limits

Each component is read against the same questions: can someone pretend to be another person, change
data, deny what they did, read what is not theirs, stop the service, or gain rights (the STRIDE list).
For the agent we add the OWASP lists for language models and agents. The IDs in the tables come from
the 2026 editions, cited at the end. They are labels that help a reader compare. They are not a claim
that we conform to anything.

The model was written from the code on `main` on 2026-12-26. Where a cell says "On `main`", the
control is newer than the last deployment. No attack was run for it, and no outside
company has tested the product. The CLI 0.0.1, the Chrome extension 0.0.5 and the VS Code extension
0.0.1 are recorded as public (the stores were last read on 2026-12-04) and are older than the code
described here. The Desktop app has never been released, and the phone apps are in no store.

## What we protect

| Asset                                               | Why it matters                                                 | Where it lives                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Chats, files, projects, memory                      | People write private and business matters here                 | Cloud: the database and private object storage. Local: only the person's device |
| Connector tokens and second factors                 | They open other companies' accounts                            | Sealed columns in the database                                                  |
| A person's own provider key                         | It spends their money                                          | The operating system's key store, or an owner-only file, on their computer      |
| The person's computer and browser                   | The agent can run commands, edit files and click               | The device                                                                      |
| Accounts, roles, workspaces, plans and credits      | They decide who sees and spends what                           | The database; the identity and payment vendors                                  |
| Our provider keys, signing keys and deployment keys | They spend our money, or let someone ship software in our name | Deployment settings and protected GitHub environments                           |
| The audit trail                                     | Without it nobody can tell what happened                       | `security_audit_logs`, `support_access_events`                                  |

## Who acts

- **A visitor without an account**, including automated traffic.
- **A signed-in person** who tries to reach another account, workspace or plan.
- **A workspace admin** who may govern their workspace and nothing outside it.
- **Content**: a web page, document, email, repository, tool result or MCP server. It has no account,
  but the model reads it, so it can try to give orders. We treat it as an attacker by default.
- **A plugin, skill or package author** whose code or text we carry.
- **A model provider or other vendor** that receives content to do its work.
- **A member of staff**, by mistake or on purpose.
- **Someone with the device or the server in hand.**

## Trust boundaries

```mermaid
flowchart TB
  subgraph Device["The person's device"]
    Apps["CLI, Desktop, Mobile, VS Code, Chrome"]
    LocalModel["Local model"]
    Shell["Command sandbox"]
  end
  subgraph Ours["AGI Cloud"]
    Edge["Edge or gateway"]
    Web["Web app and API"]
    DB["Database, cache, file storage"]
    Staff["Staff console"]
  end
  subgraph Outside["Outside, never trusted for orders"]
    Pages["Web pages, documents"]
    MCP["MCP servers, connectors"]
    Models["Model providers"]
  end
  Sandbox["Cloud code sandbox"]
  Artifact["Artifact address, separate origin"]
  Runner["Engineering runner, not in use"]
  GitHub["GitHub"]
  Apps -->|"Local"| LocalModel
  Apps -->|"Your key"| Models
  Apps -->|"commands"| Shell
  Apps -->|"Cloud"| Edge --> Web
  Web --> DB
  Staff --> Web
  Web -->|"Cloud"| Models
  Web --> MCP
  Pages -->|"content"| Web
  Pages -->|"content"| Apps
  Web --> Sandbox
  Web -->|"code to show"| Artifact
  Runner -->|"asks for work"| Web
  Runner -->|"code and problem"| Models
  Runner -->|"pull requests"| GitHub
```

Every arrow that crosses a box is a place where input is checked again. Four rules hold at all of them:
content never grants a permission, a control that cannot decide refuses, Local content does not leave
the device by itself, and a secret is never handed to the model.

## Ways in

| Entry point                                        | Who can reach it              | How the caller is proved                                                                                                                                                                                                    |
| -------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages and browser API routes                       | Everyone                      | Session cookie, plus a CSRF token on changes (`apps/web/lib/csrf.ts`)                                                                                                                                                       |
| Public API and device clients                      | Holders of a key or token     | Hashed API key with scopes, or a renewable device token (`apps/web/lib/api-auth.ts`)                                                                                                                                        |
| Webhooks from Stripe, GitHub, Slack and the stores | The internet                  | The sender's signature or signed token. Those from Stripe, the stores and one model gateway skip the routing layer (`matcher` in `apps/web/proxy.ts`)                                                                       |
| Scheduled jobs under `/api/cron`                   | The scheduler                 | Shared secret (`apps/web/lib/server/cron-auth.ts`)                                                                                                                                                                          |
| Workflow callbacks under `/.well-known/workflow`   | The host's queue              | Not checked by the app. The host must keep them private: `WEB-WORKFLOW-CALLBACK-PLATFORM-TRUST-01`                                                                                                                          |
| Uploads                                            | Signed-in people              | Account check, then [upload checks](upload-scanning.md)                                                                                                                                                                     |
| Staff console and `/api/admin`                     | Staff                         | Two ways in (`apps/web/lib/server/staff-access.ts`). An account ID on the platform admin allowlist, with nothing else checked here. Or a staff role, with an active account, a verified company address and a second factor |
| Local servers of the CLI, Desktop and AGI Code     | Programs on the same computer | A secret that is generated or configured, never built in (`check:cli-local-secret`). The computer's own address, unless the person starts the app server with `--allow-public-listen`                                       |
| Engineering runner under `/api/improvement/runner` | The machine that runs it      | One shared token of at least 32 characters. Unset or too short, nobody is admitted (`assertRunner` in `apps/web/lib/improvement/runner-auth.ts`)                                                                            |
| Remote Control relay                               | Paired devices                | Account and role credential for each pairing. Coming soon, and refused by the server                                                                                                                                        |

## Threats by component

"Residual" names an open row in the register, or says what stays true by design. Where a cell says
"none registered", we know of no open row. That is not proof that there is no weakness.

### Web app and API

| Threat                                         | Control and code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Tested by                                                                                                                            | Residual                                                                                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading another person's or workspace's data   | Row-level security through `apps/web/lib/server/rls-db.ts` on user-scoped routes; ownership in the query elsewhere                                                                                                                                                                                                                                                                                                                                                                                      | `apps/web/scripts/rls-probe.mjs`, `check:rls-boundary`, `check:db-isolation`, `apps/web/__tests__/api/chat-tenant-isolation.test.ts` | `AUDIT-RLS-SERVICE-ROLE-BYPASS-UNPROVEN-01`, `RLS-PROBE-MCP-BACKGROUND-TASKS-01`                                                                                                                                                  |
| A person who left a workspace still reaches it | Removal ends the keys, device tokens and connector shares they had there, and their sessions when that workspace is the active one (`deprovisionMember` in `apps/web/lib/services/deprovision-service.ts`). On `main`, agents they shared move to an owner of the workspace, and with migration 0492 the database refuses them the agents they built there                                                                                                                                              | `apps/web/db/neon/departed-member-agents-migration.live.test.ts`                                                                     | `WEB-SCIM-DESKTOP-GRANT-SURVIVES-01`                                                                                                                                                                                              |
| Using a suspended account or a stolen session  | `assertAccountActive` on every route that authenticates; sessions listed and revocable; a fresh confirmation for sensitive changes (`apps/web/lib/server/step-up-auth.ts`). On `main`, a password reset ends the device sign-ins made before it, at the next web sign-in or when the device renews (`apps/web/lib/server/device-password-change.ts`), and a device or desktop sign-in is handed out only to a session that is still live at the identity provider (`apps/web/lib/auth/live-session.ts`) | `check:route-account-gate`, `apps/web/app/api/auth/device/__tests__/password-change.live.test.ts`                                    | `WEB-BROWSER-ONLY-IDLE-TIMEOUT-01`, `WEB-EXPORT-DEVICE-TOKEN-01`, `WEB-SESSION-REVOCATION-CLASSIFICATION-01`, `WEB-RESET-DEVICE-SIGNOUT-DELAY-01`, `WEB-LATE-FIRST-USE-SIGN-IN-NO-NOTICE-01`, `WEB-ACCOUNT-DELETION-NO-NOTICE-01` |
| A foreign site acting for a signed-in person   | CSRF token, exact origins in `apps/web/lib/cors.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `apps/web/__tests__/security/csrf-coverage.test.ts`, `apps/web/lib/__tests__/cors.test.ts`                                           | none registered                                                                                                                                                                                                                   |
| Running script in our pages                    | Content policy with a one-time nonce in `apps/web/proxy.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                             | `check:security-response-headers`                                                                                                    | Styles and image addresses are not limited as tightly; `/security` says so                                                                                                                                                        |
| Making our server call an internal address     | The name is resolved and private ranges are refused before the call (`assertResolvedPublicHostname` in `apps/web/lib/egress-policy.ts`). A site that runs on this machine and is not in production may call a model on it (`validateProviderBaseUrl`)                                                                                                                                                                                                                                                   | `check:security-egress-inventory`, `apps/web/lib/egress-policy.test.ts`                                                              | `SECURITY-EGRESS-INVENTORY-NULLISH-FETCH-01`, `WEB-PROVIDER-ADDRESS-GATEWAYS-UNCHECKED-01`, `WEB-PROVIDER-ADDRESS-SDK-READS-REFUSED-01`                                                                                           |
| A harmful upload                               | Byte checks, credential scan, bounds on unpacking                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `apps/web/lib/security/upload-scan.test.ts`, `scripts/check-upload-inspection-coverage.mjs`                                          | Production runs without the malware scanner by the owner's decision                                                                                                                                                               |
| Using up the service or our money              | Rate limits (`apps/web/lib/rate-limit.ts`), concurrent-turn slots, a hold before each paid turn, spend limits                                                                                                                                                                                                                                                                                                                                                                                           | `apps/web/__tests__/security/rt-02-api-key-dos.test.ts`                                                                              | `BILLING-CHAT-HOLD-SIZED-BEFORE-ASSEMBLY-01`                                                                                                                                                                                      |
| Personal data or a secret in a log             | Shared redactor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `check:log-redaction`, `apps/web/__tests__/security/secret-redaction-fails-closed.test.ts`                                           | none registered                                                                                                                                                                                                                   |

### Hosted agent and its tools

The agent is the part with the least familiar threats. The full rank table, the approval rules and the
published limits are in [security.md](security.md) sections 1.1 to 1.1e.

| Threat (OWASP ID)                                             | Control and code                                                                                                                                                                      | Tested by                                                                                                                                                         | Residual                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Content gives the model orders (LLM01, ASI01)                 | Tool results enter as fenced data, never as instructions. The gate asks again when outside content, a private source and a way out meet in one run (`tool-call-gate.ts`)              | `apps/web/__tests__/security/rt-03-prompt-injection.test.ts`, `apps/web/__tests__/security/untrusted-content-fence.test.ts`, `check:tool-gate-result-containment` | A mitigation, not a proof. The limits are listed in security.md section 1.1a      |
| The agent does more than the person wanted (LLM03, ASI02)     | Each tool declares what it does. Saved "Block" wins over everything. Approval is bound to the exact action by a hash                                                                  | `tool-loop.permission-matrix.test.ts`, `tool-loop.exact-action-approval.test.ts` in `apps/web/app/api/llm/v1/chat/completions/lib`                                | `WEB-AGENT-APPROVAL-LEVEL-WIRING-01`                                              |
| Planted text comes back later as memory or a schedule (ASI06) | Saving memory or making a schedule asks when outside content is in the run                                                                                                            | `check:memory-write-gate`, `check:memory-isolation`                                                                                                               | none registered                                                                   |
| A secret reaches the model or leaves through it (LLM02)       | Results are scanned (`apps/web/lib/security/tool-result-secret-policy.ts`), and writes to connectors, shares and published artifacts are inspected (`outbound-content-inspection.ts`) | `check:connector-credential-containment`                                                                                                                          | none registered                                                                   |
| A run never stops, or repeats a paid step (LLM06, ASI08)      | Budgets for time, calls and spend; claimed operations; a reaper. See [agent-runtime.md](../architecture/agent-runtime.md)                                                             | Tests named in that document                                                                                                                                      | see that document                                                                 |
| The model answers what it must refuse                         | A safety floor for managed generation, refusal and jailbreak suites in `tools/evals`                                                                                                  | `check:managed-safety-floor`, `check:eval-safety-floor`                                                                                                           | `WEB-CHAT-PROMPT-V14-REFUSAL-REGRESSION-01`, `CI-LIVE-EVAL-CREDENTIAL-MISSING-01` |

### MCP servers, connectors, skills and plugins

How these work is in [extensions.md](../architecture/extensions.md). In production no connector can be
connected on 2026-12-26: the key that seals their tokens is recorded as not set there
(`audit/decisions/founder-actions.md`).

| Threat                                                                    | Control and code                                                                                                                                                                                                                                                                                                                                                                                            | Tested by                                                                                                    | Residual                                                                                                                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| A server's tool description hides orders, or copies another server's tool | `apps/web/lib/security/mcp-tool-inspection.ts` refuses it before the model sees it                                                                                                                                                                                                                                                                                                                          | `apps/web/lib/security/__tests__/mcp-tool-inspection.test.ts`, `check:connector-tool-gate`                   | A tool that lies about what it does is treated as able to send data out                                                                         |
| A server address points into a private network                            | `MCP_EGRESS_POLICY` in `apps/web/lib/mcp-egress-policy.ts` on every call                                                                                                                                                                                                                                                                                                                                    | `check:mcp-dial-egress`                                                                                      | none registered                                                                                                                                 |
| A token is wider than needed, or is used elsewhere                        | Scope ceilings in [security.md](security.md) section 2; tokens sealed for one purpose                                                                                                                                                                                                                                                                                                                       | `check:connector-scopes`, `check:crypto-context-binding`                                                     | `WEB-KEY-ROTATION-UNSWEPT-COLUMNS-01`                                                                                                           |
| Access continues after a disconnect                                       | Disconnect removes the grant and the saved tool choices. On `main`, signing in with another account does the same to the first one and keeps only its blocks (`releaseReplacedAccount` in `apps/web/lib/connectors/finish-authorization.ts`)                                                                                                                                                                | Tests beside `apps/web/app/api/connectors/route.ts`, `apps/web/lib/connectors/__tests__/oauth-store.test.ts` | `CONNECTOR-GOOGLE-DATA-KEPT-AFTER-DISCONNECT-01`, `SUPPORT-CONNECTOR-REVOCATION-LIFECYCLE-01`, `CONNECTOR-REPLACED-ACCOUNT-BACKGROUND-TASKS-01` |
| Somebody who lost access at GitHub keeps it through us                    | On `main`, GitHub is asked whether the account that made the link still has the repository before a private one is read and before any write (`assertLinkedAccountReaches` in `apps/web/lib/github-app.ts`; needs migration 0498). A link that does not name its account opens public repositories only, until it is made again. The person's own GitHub account, when that is on record, needs no question | `apps/web/lib/github-app.linked-account-access.test.ts`                                                      | A yes is remembered for five minutes                                                                                                            |
| An app that uses somebody's API key reaches that person's connected apps  | On `main`, they stay closed unless the request opens them with `connector_tools_enabled` (`request-processor.ts`)                                                                                                                                                                                                                                                                                           | `connector-tools-reach-the-turn.test.ts` in `apps/web/app/api/llm/v1/chat/completions/lib`                   | none registered                                                                                                                                 |
| A skill or plugin carries harmful text or code                            | Package gate before install; hashes in `skills-lock.json`; a skill that a connected MCP server publishes counts as outside content                                                                                                                                                                                                                                                                          | `check:plugin-install-gate`, `tools/skill-vetting`                                                           | `CLI-SIGNED-PLUGIN-KEY-AUTHORITY-01`                                                                                                            |

### Cloud sandboxes and artifacts

| Threat                                                             | Control and code                                                                                                                                                                                         | Tested by                                                                                      | Residual                                                                                                                |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Code in the sandbox finds our provider key                         | The key stays on the server. Coding tools get a short-lived token for a proxy (security.md section 1.6)                                                                                                  | Tests under `apps/web/lib/e2b`                                                                 | none registered                                                                                                         |
| Code in the sandbox sends data out                                 | Chat code: a fixed list of hosts. A Cloud Code session: none, that list with extra hosts checked when it starts, or the open internet after the person accepts a warning (`apps/web/lib/e2b/runtime.ts`) | the same                                                                                       | With the open internet nothing stops it. `WEB-CODE-WILDCARD-EGRESS-APEX-ONLY-01`, `WEB-ISOLATED-SANDBOX-HOST-ACCESS-01` |
| The Code agent reads or writes a credential file of the repository | Commands that name one are refused. On `main`, its file tools refuse such a path too (`apps/web/lib/services/cloud-code-agent-tools.ts`)                                                                 | `apps/web/lib/services/__tests__/cloud-code-agent-tools.test.ts`                               | `WEB-CODE-CREDENTIAL-SEARCH-READS-01`                                                                                   |
| A page in the cloud computer takes over the agent                  | Screen steps are read against the page, risky ones ask, credentials go to the person (security.md section 1.1e). Switched off unless an account has an override                                          | Tests named there                                                                              | Open decision S-F62 in `audit/decisions/open-questions.md`                                                              |
| Artifact code reaches the account or the network                   | It runs on its own origin inside a second frame with no origin of its own (`infrastructure/sandbox/index.html`)                                                                                          | `apps/web/__tests__/security/artifact-frame-isolation.test.ts`, `check:embedded-frame-sandbox` | `WEB-ARTIFACT-NAVIGATION-EXFIL-01`, `WEB-ARTIFACT-WEBRTC-DNS-EGRESS-01`                                                 |

### CLI, VS Code and Desktop

| Threat                                                | Control and code                                                                                                                                  | Tested by                                                                                                                | Residual                                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| The agent runs a harmful command                      | Command classes and approval (`apps/cli/src/safety`), rules in `crates/agiworkforce-execpolicy`, sandbox in `crates/agiworkforce-sandbox-policy`  | Tests in those crates                                                                                                    | `CLI-NEVER-RUN-FLOOR-SPELLINGS-01`, `CLI-TEAMMATE-APPROVAL-MODE-STALE-01`; there is no sandbox on Windows                |
| A cloned repository carries hooks or servers that run | A folder has to be trusted first, and each project server is approved                                                                             | `apps/cli/tests/acp_folder_trust.rs`, `apps/cli/tests/init_managed_trust.rs`                                             | `CLI-SANDBOX-PROTECTED-NAME-RENAME-IN-01`                                                                                |
| A command reads or sends secrets                      | Credential locations are hidden from sandboxed commands                                                                                           | `check:cli-local-secret`                                                                                                 | `CLI-SANDBOX-ENVIRONMENT-INHERITED-01`, `CLI-SANDBOX-EXTERNAL-NETWORK-REACH-01`, `DESKTOP-WORKSPACE-CREDENTIAL-READS-01` |
| Local content goes to our cloud                       | `guardedFetch` in `apps/desktop/src/lib/egressGuard.ts`; host-owned network policy in Rust                                                        | `check:desktop-local-egress`, `check:rust-egress-boundary`, `apps/extension-vscode/src/__tests__/trust-boundary.test.ts` | `BYOK-RUST-EGRESS-01`                                                                                                    |
| The hosted page misuses the desktop shell             | A fixed list of commands (`apps/desktop/electron/runtime/dispatcher.ts`), approved folders (`pathGuard.ts`), native questions for dangerous steps | `dispatcher.test.ts`, `pathGuard.test.ts`, `electronFuses.test.ts` in `apps/desktop/electron/__tests__`                  | `DESKTOP-AGENT-EDIT-APPROVAL-WINDOW-ANSWERABLE-01`                                                                       |

### Browser extension, phone and Remote Control

- **Chrome extension.** Its own document covers it. Open rows at the time of writing include
  `EXT-FIELD-VALUE-LEAKS-SECRET-01`, `EXT-TYPED-SECRET-IN-ACTIVITY-01` and
  `EXT-PAYMENT-SIGNAL-HEURISTIC-01`.
- **Phone.** In Local, `guardedFetch` in `apps/mobile/lib/egressGuard.ts` stops requests to our cloud,
  with three exceptions listed in [trust-boundaries.md](../architecture/trust-boundaries.md)
  (`apps/mobile/__tests__/trust-boundary.test.ts`). A lost phone is met by the encrypted store and the
  app lock. On `main`, a log-out ends the session at the sign-in service first; when nobody can say
  that it is over, nothing is cleared, the app says so and asks again, also after it was closed
  (`apps/mobile/src/features/auth/store.ts`, `pendingSignOut.ts` beside it). A reset of the app lock
  opens the lock only once the sign-in is gone: ended at the service, or, behind the lock of a cold
  start, removed from this device (`clearAuthSession` in `apps/mobile/services/authSession.ts`).
  Residual: `MOBILE-PUSH-RELEASE-BYPASS-01`, `MOBILE-SIRI-ROTATION-DISABLE-01`.
- **Remote Control.** Each device holds a credential for its role, which is replaced at every connection
  (`services/signaling-server/src/pair-token.ts`), and the relay asks the web app whether a pairing may
  go on. Messages are signed, but the relay can read them:
  `DESKTOP-REMOTE-CONTROL-RELAY-READS-PAYLOADS-01`. The feature stays refused until it is released.

### Supply chain and releases

| Threat                                 | Control and code                                                                                                                                                         | Tested by                                                                                     | Residual                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A dependency turns bad                 | New versions wait before we take them, and trust may not drop (`pnpm-workspace.yaml`); `deny.toml`; [dependency-patches.md](dependency-patches.md)                       | `check:supply-chain`, the gates in [vulnerability-management.md](vulnerability-management.md) | `AUDIT-SUPPLY-CHAIN-BASE-ARG-OMISSION-01`                                                  |
| A workflow action turns bad            | Actions are pinned to a commit                                                                                                                                           | `scripts/check-action-pins.sh`, `check:workflow-hardening`                                    | `RELEASE-MOBILE-TAG-CODE-BEFORE-APPROVAL-01`                                               |
| Someone ships software in our name     | Protected GitHub environments with approval (`.github/rulesets/environments.json`); signed manifests; [release-architecture.md](../architecture/release-architecture.md) | `scripts/release/check-release-environments.mjs`                                              | `SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01`; custody and quarantine in security.md section 4 |
| A change to `main` that nobody checked | Pull request, resolved comments, the "CI complete" check and a merge queue                                                                                               | The ruleset on GitHub                                                                         | One maintainer, so nobody else approves (`.github/rulesets/README.md`)                     |

### Administration and staff

Staff rights, limits and the audit record are in [administration.md](../architecture/administration.md).
Reading a customer's workspace needs a grant that a second person approves
(`docs/runbooks/break-glass-production-access.md`). Whoever holds the database owner's connection or the
server can still go around the application, so the record is made to show it rather than to prevent it.
Residual: `STAFF-AUDIT-OWNER-MUTABLE-01`, `WEB-SUPPORT-RECOVERY-UNVERIFIED-EMAIL-01`,
`WEB-SUPPORT-RECOVERY-OLD-CASES-OWNED-01`.

### Product improvement engine

Implemented on `main`, not deployed, and off until the founder turns on the lever
`platform.product_improvement`. When it is on, a model sorts what people report. When a person starts it or
the founder's settings allow it, a runner on GitHub Actions or on a Mac of ours writes a change and opens a
pull request. So a stranger's words stand at one end and our code at the other. Two boundaries hold
between them. The report itself never reaches the agent that writes code, only the cleared description the
analyst made of it. And no answer of a model allows a merge or a deployment: code decides that from stored
facts. How to run it is in
`docs/runbooks/product-improvement.md`. The agents in `.claude/agents` are something else.

Paths in this table start at `apps/web/lib/improvement` unless they name another folder.

| Threat (OWASP ID)                                                        | Control and code                                                                                                                                                                                                                                                                                                                                                                                                                                     | Tested by                                                                                                                                           | Residual                                                                                                  |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| A report gives orders to a model (LLM01, ASI01)                          | It is sent as one JSON object, never as instructions (`callPlatformModel`). Code looks for orders beside the model (`givesInstructions`). Such a report cannot reopen a problem or change its kind (`joinIssue`), and no agent starts on a problem made from one until a person clears its mark (`agents_wait_for_person`)                                                                                                                           | `suspicion.test.ts` and `analyze-report-job.live.test.ts` in `intake/__tests__`                                                                     | A mitigation, not a proof                                                                                 |
| A secret or contact details reach the model or stay in a problem (LLM02) | A report is stored without the secrets we recognize (`feedbackRow` in `apps/web/lib/server/feedback-intake.ts`). The model gets no account, conversation, picture or log (`prepareReport`), and nothing is sent that still looks like a secret (`assertNoLeaks`). What the model wrote is cleared before it is stored (`cleanText`)                                                                                                                  | `sanitize.test.ts` and `analyze-report-job.live.test.ts` in `intake/__tests__`, `__tests__/platform-model-call.test.ts`                             | Only known shapes are found                                                                               |
| The agent that writes code does more than its task (LLM03, ASI02)        | It has file tools only: no shell, no web tool, no MCP server, and no settings of the machine or the repository (`claudeArguments` in `tools/improvement-runner/src/engines/claude.ts`). The runner and the server both refuse a change to the files that hold its limits (`FORBIDDEN_PATHS` in `packages/contracts/cloud-contracts/src/improvement-risk.ts`). The tests it wrote run without network, home folder or credentials (`platformSandbox`) | `engines.test.ts`, `fix.test.ts` and `sandbox.test.ts` in `tools/improvement-runner/__tests__`; `improvement-risk.test.ts` in the contracts package | There is no sandbox on Windows, and an operator can allow a machine without one                           |
| A credential leaves in a change (LLM02)                                  | The model program gets its own sign-in and none of the runner's secrets (`engineEnvironment`). Every added line, file name and pull request text is searched for held values and known shapes before the commit (`createCredentialSearch`)                                                                                                                                                                                                           | `engines.test.ts` and `fix.test.ts`, as above                                                                                                       | Limits are listed in `tools/improvement-runner/README.md`                                                 |
| A change merges or goes live that nobody allowed                         | `decideMerge` and `decideDeploy` judge one exact commit. High risk needs the platform admin (`improvement.approve_high`, which no staff role holds) and a fresh proof (`admin.improvement_approval`). Risk comes from the files changed and the kind of problem, never from what the agent that wrote the change says. The automatic limits are `none` until the founder raises them                                                                 | `merge-policy.test.ts` and `trust.live.test.ts` in `delivery/__tests__`; `decisions.test.ts` in `apps/web/app/api/admin/improvement/__tests__`      | With a raised limit, a change up to that risk merges or goes live without a person                        |
| Somebody else speaks as the runner                                       | The token opens the runner's addresses and nothing else, and it is no GitHub credential. A pull request is taken only from the repository the server is set to (`isOwnPullRequest`)                                                                                                                                                                                                                                                                  | `runner-routes.test.ts` in `apps/web/app/api/improvement/runner/__tests__`, `delivery/__tests__/trust.live.test.ts`                                 | What the token allows, and what to do when it leaks: `tools/improvement-runner/README.md` and the runbook |
| A fix shows a security weakness before it is live                        | In a public repository no agent writes that fix; a person does, through a private advisory (`requirePrivateFix` in `tools/improvement-runner/src/task.ts`). The alert names the problem's number only (`raiseAlert`)                                                                                                                                                                                                                                 | `fix.test.ts`, as above; `analyze-report-job.live.test.ts`                                                                                          | none registered                                                                                           |
| Work never stops or spends too much (LLM06, ASI08)                       | A daily budget for each AI employee that calls a model. What a reading or a task may cost is set aside before it starts (`reserveForReport`, `openBudget`); limits on tries, on tasks at once and on readings for each account; a lease that expires; agents stop in an area where a fix came back (`pauseAreasOfIssue`)                                                                                                                             | `claims.live.test.ts` and `results.live.test.ts` in `tasks/__tests__`, `analyze-report-job.live.test.ts`                                            | `WEB-IMPROVEMENT-PULL-REQUEST-UNKNOWN-AFTER-CRASH-01`, `WEB-IMPROVEMENT-WATCH-HELD-BY-UNREAD-01`          |

### Hosting

- **Today: Vercel and Neon.** The host keeps the workflow queue private and gives a bot check. The
  database accepts connections over the internet with a password, so the connection string is a secret of
  the first order.
- **Our own machine: prepared, not in use.** Only an outgoing tunnel, a gateway that deletes every header
  a visitor could forge and answers 404 on internal paths (`infrastructure/self-host/Caddyfile`),
  containers without extra rights, separate networks for the programs that meet strangers, and a
  database that has no internet (`compose.yaml` in the same folder). Tested by `infrastructure/self-host/self-host.test.mjs`, never on a Mac. New threats that come
  with it are theft, a lost password and one place with no second machine; `docs/runbooks/self-host.md`,
  "What is weaker than today", lists them and `docs/runbooks/personal-data-breach.md` says what to do.
  Residual: `SELF-HOST-IMAGES-UNSCANNED-01`.
- **A customer who hosts the product** takes over the edge. They must keep the workflow callbacks and
  `/api/cron` private and set every required secret; `apps/web/lib/validate-env.ts` refuses to start
  without some of them and only warns about others.

## What we accept or leave out

- A person who approves a harmful action has approved it. We make the question clear; we do not overrule
  the answer.
- A computer that is already under someone else's control is out of scope.
- A vendor's own breach is outside our control. We limit what each one receives, and `/subprocessors`
  names them.
- Our guards read source text in many places, so a guard can pass on a change it did not understand. The
  `AUDIT-` rows in the register name the known blind spots. Read a guard's matching logic before you rely
  on it.

## Keeping it true

**When.** Before you merge a change that adds one of these: a permission, a connector or a wider scope, a
network destination, a sandbox or a way to run code, a local server, a tool that acts, a staff action, a
new hosting place, a new vendor that receives content. Also after every incident of severity 1 or 2, and
as part of the move to our own machine. No fixed yearly review is recorded; the Platform lead decides one.

**How.**

1. Draw the change on the diagram. Name the asset, the actor and the boundary it touches.
2. Follow the untrusted input to the place where it acts. Name the control that stops it, with its file.
3. Write a test that fails without the control.
4. Update the row here in the same change, and the public page if a sentence there changes
   (security.md section 1 explains the link between code and copy).
5. What you cannot close becomes a row in `audit/registers/known-flaws.md`. Cite its ID here. Never
   describe here how to use an open weakness, because this repository is public.

A second person reviews it. For a finished fix that is the security auditor, for a design the Platform
lead.

## Related documents

[security.md](security.md), [vulnerability-management.md](vulnerability-management.md),
`docs/runbooks/incident-response.md`, `docs/runbooks/personal-data-breach.md`,
`knowledge-base/40-systems/security-and-privacy.md`, `knowledge-base/40-systems/execution-boundaries.md`,
`docs/architecture/services-and-dependencies.md`.

## External references

Read 2026-12-26.

- [OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/) and
  [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/):
  the names behind the LLM and ASI labels.
- [OWASP API Security Top 10](https://owasp.org/API-Security/): the usual ways an API leaks or is overused.
- [OWASP ASVS 5.0.0](https://asvs.owasp.org/): a list of what such documents should define. OWASP certifies nobody.
- [NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework): risk words for AI
  systems. Version 1.0 is the final text; a revision was in draft on the day we read it.
- [Model Context Protocol, revision 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28):
  the authorization rules for servers and clients, and the warning that tool descriptions are not to be trusted.
