# Trust-Mode × Surface Matrix

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

The authoritative per-surface definition of which **trust modes** (Local / BYOK / Managed Cloud) and **model sources** each surface exposes, and which surfaces **share cloud chats**. Founder-stated 2026-06-20. This refines the Local / BYOK / Managed Cloud boundaries in `AGENTS.md` section 6 into exact per-surface rules. When a surface's code disagrees with this table, the code is the bug.

It does not own what an agent may do inside a boundary ([`docs/security/security.md`](../security/security.md)), what can go wrong at each one ([`docs/security/threat-model.md`](../security/threat-model.md)), how a managed route is chosen ([`provider-routing.md`](provider-routing.md)) or the rules for a person's own key ([`byok-provider-strategy.md`](byok-provider-strategy.md)).

The label a person reads comes from `PRIVACY_MODE_DISPLAY` in `packages/contracts/types/src/suite-contracts.ts`. Code, routes and stored values keep the older names (D-2026-12-24-09).

| Where the model runs                                            | Name in code | Label in the apps                                           | State                     |
| --------------------------------------------------------------- | ------------ | ----------------------------------------------------------- | ------------------------- |
| On the person's device                                          | `local`      | Local                                                       | Implemented on main       |
| At a provider, on the person's key                              | `byok`       | Your key (BYOK stays on the `/byok` page and in legal text) | Implemented on main       |
| At a provider, on AGI's account                                 | `managed`    | Cloud                                                       | Implemented on main       |
| In the maker's own agent, on a plan the person already pays for | none yet     | Your plan                                                   | Planned (D-2026-12-24-03) |

Vocabulary:

- **Local** = on-device local LLMs; data never leaves the device.
- **BYOK** = user-owned provider API keys; requests go **directly to the user's provider**, never through AGI cloud; provider is labeled. (From AGI's trust view this is a _private_ path, not the AGI-cloud path.)
- **Managed Cloud / Subscription** = AGI-hosted access to API providers,
  admitted through the user's canonical AGI entitlement. It is the only path
  that crosses into AGI Cloud. Managed Free is public alpha and enabled after
  sign-in (2026-06-27, CLOUD-01). Paid-only routes require an existing paid
  entitlement; new paid acquisition on Web remains waitlist/access-code gated
  (2026-09-21), while Mobile store in-app purchase has neither (2026-10-19) once it is enabled; the current Mobile build sells nothing (`nativePurchases: false` in `apps/mobile/src/features/billing/storePurchases.json`). Metering and abuse controls keep pace with Free usage, and
  commercial controls gate paid launch. `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an
  incident-response kill-switch only.
- **Your plan** (Planned, D-2026-12-24-03) = a subscription the person already
  has with another company, used in AGI Code on Desktop only. AGI starts that
  company's own unmodified agent on the person's computer and the person signs in
  on that company's page. AGI never asks for, reads, stores or forwards that
  company's password or token, and no such request passes through AGI's servers.
  It is not a mode in this repository's code today; see
  [the rules below](#your-plan-planned).

## The matrix

This table is **policy**: which trust modes each surface is permitted to expose.
A check mark means allowed, not shipped.

Implementation status is generated from the harness catalog into
[`docs/generated/trust-mode-surface-matrix.md`](../generated/trust-mode-surface-matrix.md)
and will disagree with this table wherever a permitted mode is not finished yet.
The generated matrix still inventories retained and forthcoming implementations.
It does not make a retained Tauri profile a public Desktop capability.

The site offers the VS Code extension as available (`SURFACE_STATUS` in
`apps/web/lib/surface-status.ts`). The live Marketplace listing was not read for this
page; what was last recorded about it is in
[`public-launch.md`](../runbooks/public-launch.md#go-or-no-go-every-surface).

| Surface     | Local LLMs |      BYOK      | Managed Cloud (subscription) | Cloud chat sync                                    |
| ----------- | :--------: | :------------: | :--------------------------: | -------------------------------------------------- |
| **Mobile**  |     ✅     | ❌ **no BYOK** |              ✅              | ✅ shared with web + desktop                       |
| **Web**     |     ❌     |       ❌       |      ✅ **cloud only**       | ✅ shared with desktop + mobile                    |
| **Desktop** | Code only  |   Code only    |  ✅ **chat is cloud only**   | ✅ shared with web + mobile                        |
| **CLI**     |     ✅     |       ✅       |  ✅ (subscription required)  | separate (coding sessions)                         |
| **VS Code** |     ✅     |       ✅       |  ✅ (subscription required)  | separate (coding sessions)                         |
| **Chrome**  |     ❌     |       ❌       |      ✅ **cloud only**       | ✅ eligible chats mirror to shared account history |

## Per-surface rules (exact)

- **Mobile**: two modes only: **Local** (on-device) and **Cloud** (subscription). **BYOK is NOT offered on mobile** (no direct provider-key entry). Cloud chats sync with web + desktop.
  - **Cloud requires the account's current permission to share with AI providers.** The permission is recorded on the device for the signed-in account that gave it, covers the providers it named, and is never current for another account or while a withdrawal is in progress (`apps/mobile/services/providerConsent.ts`). Every write of the app mode passes one admission, so the mode cannot be Cloud without it; the person is asked when entering Cloud, and declining keeps Local (`apps/mobile/src/features/chat/store/cloudModeDoor.ts`). Withdrawing it returns the app to Local, stops live voice and streaming answers, pauses the account's active schedules and running tasks, and turns off Ask from Siri on iOS (`apps/mobile/src/features/settings/cloud-privacy/CloudProviderSharingGroup.tsx`).
  - **In Local, `guardedFetch` lets no request reach a managed-cloud host except three, and only the third carries anything from a chat.** `guardedFetch` in `apps/mobile/lib/egressGuard.ts` treats the managed cloud as open only when the mode is Cloud and the permission is current; otherwise it throws `EgressBlockedError` before any network I/O except for: (1) the signed-in account controls (Terms acceptance, account deletion status, scheduling and cancellation, the identity check for account deletion only, and the data export), because deletion and export are data rights that must not depend on sharing with AI providers; (2) the withdrawal controls (list the account's workspaces, list the schedules of each and set one inactive, list unfinished runs and pause one, revoke the Ask from Siri token), because a withdrawal must be able to stop standing work from either mode; (3) a content report the person chooses to send with its own Send tap, which carries the excerpt being reported, except while a withdrawal is in progress. Each of (1) and (2) needs the exact API origin, a Bearer token and an allowed method on an allowed path; the account controls take no query; the identity check and the export also fix their body, and the withdrawal controls fix their body and allow only paging, run state and token-revocation query keys. Sign-in and session refresh do not pass through `guardedFetch`: they run through the auth provider's SDK and reach its hosts, which `OUR_CLOUD_HOSTS` lists, in either mode. `apps/mobile/__tests__/trust-boundary.test.ts` holds this rule.
- **Web**: **Cloud only.** No local, no BYOK. Cloud chats sync with desktop + mobile.
- **Desktop**: **Chat is Cloud only.** The public Electron application loads the
  managed account surface for chat and rejects local-inference commands there. It
  accepts no provider key for chat. Its local coding sessions run the bundled CLI,
  so they can use a local model or a provider key set up in the CLI, and they stay
  separate from the Cloud chat store. Approved folders, computer use, and other
  device tools do not change the conversation's managed-cloud trust boundary.
  Cloud chats sync with web + mobile.
- **CLI**: local-first coding agent. Model access via **subscription** (must be present to reach managed models), **BYOK**, and **local models**. Coding sessions are separate from the chat app's cloud history.
- **VS Code**: **same as CLI** (subscription + BYOK + local; coding sessions separate).
- **Chrome**: **Cloud only.** `chrome.storage.local` remains authoritative, but a signed-in conversation automatically mirrors into the shared account store when every turn was inferred in Managed Cloud. It then appears in Web, Mobile Cloud, and Desktop. Unknown-provenance or any Local/BYOK turn permanently disqualifies that conversation.

## Coding sessions in the chat store: an open difference

The matrix and invariant 4 keep coding sessions out of the shared chat store. The code copies one kind into it:
after every turn of a saved session that runs on Managed Cloud, the CLI pushes the messages to the account
(`sync_to_account` in `apps/cli/src/agent/mod.rs`). VS Code and local Desktop coding sessions run the same path.
Local and BYOK sessions are refused by that client and never leave the device this way. Whether the rule or the
code changes is a founder question, recorded in section 25 of
[`requirements.md`](../product/requirements.md) with CLI-SYNC-001, VS-SYNC-001 and DT-CODE-003. Do not change
either side before it is answered.

## Your plan (planned)

Nothing in this section is built in this repository. It is the rule the work must meet, from [the decision record](../decisions/2026-12-24-agi-code-redesign-and-own-plans.md):

- **Desktop, AGI Code only.** Web, Mobile, Chrome, CLI and VS Code do not offer it. The AGI account stays the person's identity.
- **The content goes to that company, under the person's own agreement with it.** AGI is not in the path, so AGI's promises about Cloud do not cover it, and the screen must say so in words.
- **No silent move.** A session goes to or from "Your plan" only when the person chooses it, as for the other three.
- **Off until permitted.** Another company's agent stays off until its terms are read for a commercial product; the record names what each company still has to confirm.

The local parts it will use, and the boundary of the AGI Code window (its own server, port, session and folder rules), are in [`desktop.md`](desktop.md#agi-code-view). Which program is meant by "AGI Code" is in [`agi-code.md`](agi-code.md).

## What a model provider may keep or train on

Crossing into BYOK or Managed Cloud means a third company receives the content. What it may do with it is not decided here:

- **Per provider:** `governance` in `packages/ai/model-registry/catalog/provider-governance.json` holds each provider's retention class, zero-retention availability, training position, region and the official page it was read from, with the date. A value that could not be confirmed is recorded as unknown and is not treated as a promise.
- **Managed Cloud, enforced:** a person or workspace that opted out of training is only routed to providers whose recorded position keeps input out of training (`noTrainingOnly` in `packages/ai/routing/src/auto.ts` and `apps/web/lib/server/managed-cloud-routing/admission.ts`). A zero-retention workspace is refused a route that does not qualify. The rules and their order are in [`provider-routing.md`](provider-routing.md).
- **BYOK and Your plan:** the person's own account and agreement with that company decide. AGI does not see the traffic.
- **What we tell people:** `/privacy` and `/subprocessors`. AGI's statement that it does not train its own models on customer content is not a promise on a provider's behalf.

## Invariants to enforce (the "clean separation")

1. **Local never crosses to AGI cloud.** A Local-mode chat/file/tool result must never be routed to managed cloud or have its content/telemetry leave the device.
2. **BYOK is private and surface-scoped.** BYOK requests go direct to the user's provider with a visible provider label; BYOK is available in the released **CLI**, is permitted in the **VS Code** extension, and is reachable on **Desktop** only in a local coding session, which runs the CLI with the keys saved there. It must be absent on Mobile, Web and Chrome, and in Desktop chat.
3. **Managed Cloud is the only metered egress** and is gated by subscription/entitlement; it is the only path that writes to the shared cloud chat store.
4. **Cloud chat store is shared by Web + Desktop + Mobile**, and provenance-eligible Chrome Managed Cloud chats automatically mirror into it. Chrome's local store remains authoritative; CLI/VS Code coding sessions are separate from the chat store. The code does not follow the last part for a coding session that runs on Managed Cloud: see [the open difference](#coding-sessions-in-the-chat-store-an-open-difference).
5. **Local→BYOK / Local→Cloud transitions are explicit** (fork/continuation with context selection, secret scan, payload preview, consent, provider label), never silent.

## Model env-gating

Models that **require an execution environment** are grayed out in every model picker until that environment is available. A catalog entry declares it with `requiresEnvironment: 'e2b' | 'local-runtime'` (`packages/contracts/types/src/model-catalog.ts`), `evaluateModelEnvironment` decides selectability, and the web, mobile, VS Code and CLI pickers gate on it. No model in the catalog declares it today (`packages/contracts/types/src/__tests__/model-catalog.test.ts`), so nothing is grayed out yet. The `e2b` environment is the managed code-execution sandbox.

## Verified competitor topology informing this decision

`docs/research/cross-surface-continuity-2026-09-21.md` (verified 2026-09-21) found the separation this matrix requires in the leaders' products:

- ChatGPT keeps Cloud Work conversations synced across web, mobile and desktop while Local conversations stay on the computer.
- Claude's Cloud work follows the account across Web, Desktop, Mobile and the Chrome side panel, while local files, local connectors, browser use and computer use depend on the Desktop host, and memory is not shared with local computer sessions.
- Local coding work in ChatGPT Codex and Claude is steered from another client through a projection, not by copying local authority into the shared chat store.

AGI's exact product decision remains founder-owned and stricter where stated above: Web/Desktop Cloud/Mobile Cloud share the consumer Cloud store; eligible Chrome Managed Cloud conversations mirror into it automatically while Chrome remains locally authoritative; Local never syncs; CLI/VS Code share separate developer sessions.

Evidence:

- `docs/research/cross-surface-continuity-2026-09-21.md`
- `docs/research/chatgpt-claude-ecosystem-delta-2026-09-21.md`
- `docs/product/experience-contract.md`
