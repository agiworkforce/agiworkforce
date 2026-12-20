# Founder decisions, 2026-11-28

Status: Current
Owner: Founder, recorded by the agent-contract work
Last updated: 2026-11-28

The founder's answers to every question in `audit/decisions/open-questions.md` as it stood on
2026-11-28. A decision here is not its implementation: each one that needs work is a row in
`audit/registers/capability-gaps.csv` (named below) with its acceptance criteria, and closes only
when that work is verified. Nothing here authorizes production deployment, external account
registration, purchases or changes to production resources; all work and verification is local.

## How decisions are made from now on

- **D-2026-11-28-00 Engineering questions are decided by engineering.** The founder decides product
  direction, business requirements, privacy guarantees, commercial priorities and accepted risk.
  Implementation choices that investigation can settle are made by the engineer, recorded here
  with the reasoning and implemented, not filed as founder questions. Open items are classified as
  founder business decision, founder account or contract action, legal or compliance review,
  engineering decision, delegated product-design decision, missing implementation, missing
  verification, or external dependency. A resolved question follows: decision record, source
  document, contracts, implementation, regression test, local verification, ledger update, removal
  from the open-questions register. Architectural changes that the flexibility goals need are
  authorized locally; speculative infrastructure is not.

## Product requirements

- **D-2026-11-28-01 Mobile local inference with downloadable model packs.** Local inference works
  without a cloud account or network once a model is installed, behind one application-level
  inference interface over several runtimes (platform models, Apple Foundation Models, Android
  AICore, ExecuTorch, GGUF runtimes) chosen by device capability. Packs download separately and
  carry a versioned, signed manifest with hardware and memory requirements, license, size and
  hash; download shows progress and can pause and resume; installation checks storage and
  integrity; packs update and uninstall. No silent multi-gigabyte download and no silent switch of
  a local request to cloud. The runtime mix and shipping mechanism are an engineering decision
  after device, licence and App Store review. Backlog: CAP-070.
- **D-2026-11-28-02 VS Code BYOK without the CLI.** VS Code reuses the shared provider, credential,
  configuration, registry and inference contracts the CLI establishes, but users configure
  providers and keys in the extension and never need the CLI installed. Start once CLI BYOK is
  verified. Local and BYOK stay free. Backlog: CAP-071.
- **D-2026-11-28-03 App Store privacy labels from an audit, not a guess.** Labels are proposed only
  after a Mobile data-flow and third-party SDK audit covering managed cloud, BYOK, local,
  authentication, analytics, crash reporting, search, connectors, storage, memory and
  notifications, separating on-device processing from data transmitted or retained, against
  Apple's current requirements. A local mode does not make the app collect no data. The founder
  reviews the proposed labels and evidence before submission. Backlog: CAP-072.
- **D-2026-11-28-04 Server-authoritative invitations.** Single-use by default, configurable expiry,
  revocation, controlled multi-use campaigns and a separate admin permission; codes are
  cryptographically random and stored only as hashes; redemption is atomic and cannot double
  count; issuance and redemption are rate limited per account, IP and risk with configurable
  defaults; redemption never bypasses account security, entitlements or usage limits. Initial
  thresholds are set and tested by engineering. Backlog: CAP-073.
- **D-2026-11-28-05 Provider privacy and retention metadata.** One provider-independent schema that
  separates model developer, inference provider, gateway, endpoint, account configuration and
  processing location, and records training use and its default, zero-retention availability and
  whether it is active for our account, prompt, response, file and abuse-monitoring retention,
  processing and storage locations, subprocessors, contract requirements, applicable models and
  endpoints, source, verification date and a verified, conditional or unknown state. No-training is
  not zero retention; endpoint facts are never inferred from marketing; unknown stays unknown and
  is ineligible for automatic routing when a request needs strict privacy or a region. Backlog:
  CAP-074.
- **D-2026-11-28-06 Local storage stays local and protected.** Local conversations, memories, files,
  artifacts and credentials stay on the device unless the user authorizes transmission or sync;
  each platform uses protected app storage and its secret store (Keychain, Android Keystore,
  Windows credential protection or equivalent) for keys and credentials; no plaintext keys in
  config or logs; sensitive databases and artifacts are protected at rest; exports may be plain
  formats with a notice; browser storage is never described as OS-protected; sync never turns on
  silently. Per-platform implementation is documented. Backlog: CAP-075.
- **D-2026-11-28-07 Provider-independent memory import.** Structured and text imports produce
  candidate memories normalised to the canonical memory representation, which the user reviews,
  edits, selects or rejects before saving. Imported content is untrusted data, never instructions;
  duplicates, conflicts, malformed, outdated and sensitive content are handled. Deterministic
  parsing and schema validation first, a model only for unstructured text. Backlog: CAP-076.
- **D-2026-11-28-08 Provider-independent artifacts and honest retention.** One artifact
  representation and renderer covers text, writing, code, charts, diagrams, interactive apps,
  documents, spreadsheets, presentations and images; executable artifacts are sandboxed; artifacts
  in ordinary chats stay with the chat or project under disclosed limits, can be exported and
  deleted; temporary chats never make artifacts permanent; temporary execution storage has a short
  documented expiry; no surprise expiry of paid users' work. Actual behaviour is documented before
  any retention promise. Backlog: CAP-077.
- **D-2026-11-28-09 One versioned host protocol.** Desktop talks to Chrome, Mobile, CLI and other
  surfaces through one versioned, authenticated application protocol with capability discovery,
  version negotiation, request identity, permissions, cancellation, structured errors and results,
  over whichever transport fits the platform. No unauthenticated local port or unrestricted
  execution; mobile needs explicit pairing; local IPC is distinct from internet relay; the relay
  provider can change without changing the protocol. Backlog: CAP-078.
- **D-2026-11-28-10 One billing and usage ledger; a Cloud release blocker.** One authoritative,
  auditable ledger separates provider-reported usage, internal cost, billable usage, allowance,
  reservation, settlement, refunds and adjustments, failed and cancelled requests, cached and
  reasoning tokens, tool and agent costs, and the model and provider actually used; money is exact
  and pricing versioned; settlement is idempotent and corrections append, never overwrite;
  platform failures do not consume allowance; cancelled and partial results follow a disclosed fair
  policy; BYOK is never billed as managed and local needs no cloud ledger; future gateways and our
  own GPUs fit. Managed Cloud is not recommended for public launch until billing is verified
  locally. Backlog: CAP-079 (release blocker for managed Cloud).
- **D-2026-11-28-11 Visual artifacts: useful, web first.** Interactive apps, charts, diagrams,
  dashboards, document previews, images, website previews and editable content on the shared
  artifact architecture, web first; not a Figma or Canva replacement. Exports (PNG, SVG, PDF, HTML,
  source, document formats) are advertised only once verified. Backlog: CAP-077.

## Execution-plan architecture (`docs/architecture/execution-plan-contract.md`)

- **D-2026-11-28-12 OQ-1: split resolvers under one contract.** TypeScript is canonical for every
  managed-cloud routing decision; Rust keeps independent local and BYOK routing that works
  offline. Both consume one contract, registry, capability and unavailable-reason vocabulary and
  shared conformance fixtures, generated from shared schemas where practical; managed clients never
  override server routing; divergence fails a conformance test. Backlog: CAP-080.
- **D-2026-11-28-13 OQ-2: deterministic registry identity.** The generated registry records source
  revision, generation time, schema version and a content hash that does not change for identical
  content. Execution records separate requested and resolved model, developer, inference provider,
  endpoint and gateway, provider-reported snapshot, registry revision, adapter version, execution
  configuration, harness fingerprint, system-prompt version and tool configuration. A mutable
  provider alias is recorded as not guaranteeing a snapshot. Backlog: CAP-081.
- **D-2026-11-28-14 OQ-3: separate service vocabulary.** Requested service class (automatic,
  standard, economy, priority), execution mode (interactive, background, batch), reasoning effort,
  speed preference and the provider-reported tier are separate fields. Fast never implies a
  provider's premium tier; provider tiers map in adapters from current official documentation; no
  silent switch to a costlier tier; requested and actual are both recorded. Backlog: CAP-082.
- **D-2026-11-28-15 OQ-4: verifier is an execution capability.** A shared verifier contract in the
  orchestration layer, invoked by managed execution and by the local and BYOK execution paths;
  deterministic checks first, a model only where it adds value, proportional to risk; outcomes are
  passed, failed, skipped, unavailable or inconclusive, and skipped is never reported as passed.
  Backlog: CAP-083.
- **D-2026-11-28-16 OQ-5: approval is enforced server-side and fails closed.** The authoritative
  permission and execution layer enforces approval before destructive, expensive, sensitive or
  restricted actions; every surface can show the request and return the decision; without a
  decision the action does not run. Approve, deny, cancel, expire and retry are verified. A missing
  gate is a release blocker; the approval files in `audit/blockers/` are release scope. Backlog:
  CAP-084.
- **D-2026-11-28-17 OQ-6: a task identity.** The execution layer owns a task identity distinct from
  conversation, message, provider request, tool call and sub-agent; retries, tools, sub-agents and
  artifacts of one task share it; completion, failure, cancellation, partial success and
  verification are defined once; cost per successful task counts failed attempts, retries and
  sub-agents; idempotency prevents double counting; local tasks stay local. Backlog: CAP-085.
- **D-2026-11-28-18 OQ-7: no unverified model claims.** The 2026-09-01 step-up claim is verified
  from provider documentation or reproducible evaluation, or removed from planning, routing and
  economics. Registry changes need evidence. Backlog: CAP-086.
- **D-2026-11-28-19 OQ-8: cost per task is managed-only by default.** Managed CPST is
  authoritative; local and BYOK may keep optional local measurements; no mandatory cloud telemetry
  from local execution and no prompts, responses, memory, files, keys or identifiable usage sent for
  our metrics; opt-in diagnostics are disclosed; BYOK estimates are labelled as estimates.
  Backlog: CAP-085.

## Guardian (`docs/specs/guardian-phase-3/spec.md`)

- **D-2026-11-28-20 GitHub App and branch protection stay with the founder.** Production App
  registration, installation and credentials, and any branch-protection change, remain founder or
  operator actions. Everything verifiable with local fixtures and test credentials is completed,
  with setup steps for the operator. AGI Guardian / Final Policy is not made a required check until
  a shadow-mode review establishes its precision and false-positive rate; the recommendation then
  comes with that evidence. Backlog: CAP-087.

## Free-inference research workbooks

- **D-2026-11-28-21 Not approved yet.** `docs/research/free-inference-tos-workbook-2026-09-01.md`
  and `docs/research/provider-free-value-matrix-2026-09-01.md` stay draft. Engineering revalidates
  them against current official terms for commercial use, managed inference, redistribution,
  customer-facing use and volume; separates production free tiers from evaluation credits,
  personal allowances, promotions and research-only access; never builds economics on free-account
  abuse, limit circumvention or account rotation; classifies each provider as production,
  development-only or needing an agreement; and prepares a sign-off recommendation of what is
  verified, changed, needs legal review or is uncertain. Paid-inference release is not blocked by
  this. Backlog: CAP-088.

## Registers and evidence

- **D-2026-11-28-22 The ledger is the one capability and verification registry.** `audit/ledger/`
  is authoritative; `docs/product/surface-feature-matrix.*` becomes a generated view checked for
  consistency, after its unique content is carried into the ledger. The ledger separates
  availability, implementation, verification, surfaces, model configurations, limitations, demo
  and release readiness, dependencies, evidence and re-verification conditions. No third registry.
  Backlog: CAP-089.
- **D-2026-11-28-23 Every verification is reusable evidence.** A meaningful verification records
  capability or test identity, date, build, surface, model, provider and configuration,
  dependencies, method, outcome, evidence location, regression tests and limitations, so
  `pnpm evidence:affected` can tell which results still hold. No invented history; recovered
  evidence keeps its real date and build; missing evidence stays unverified. Records fill through
  real work, not mass testing. Backlog: CAP-089.

## UI gap campaign calls (2026-10-22 round)

- **D-2026-11-28-24 Chat system prompt.** One more targeted paid gate, about $2, for a v14;
  `chat.system@6` stays pinned until a candidate passes. v11 to v13 are not adopted for being newer.
  v14 keeps the privacy, authority, security and instruction-hierarchy rules, fixes the memory
  settings location, derives navigation facts from app configuration where practical, does not
  grow the prompt, and reuses earlier results and regression fixtures. If it fails, find the cause
  and move behaviour into application logic where prompts cannot hold it. Backlog: CAP-090.
- **D-2026-11-28-25 Team and Enterprise do not train.** Default and enforced through routing,
  provider configuration and agreements, with no fallback to a provider that breaks the
  organisation's policy. Proposed wording: "Your Team or Enterprise workspace content is not used
  to train AI models under our standard business data policy." It is published only after it is
  checked against provider agreements and processing and reviewed by counsel; retention is
  disclosed separately. Backlog: CAP-091.
- **D-2026-11-28-26 Temporary chats never train and never persist.** Always routed to no-training
  configurations whatever the user's setting; not in history, memory or personalization; minimal
  retention of content and artifacts; if no eligible provider exists, the user is told rather than
  routed elsewhere. Proposed wording: "Temporary chats are not added to your conversation history
  or memory and are not used for model training. Limited retention may apply where necessary for
  security or service operation, as described in our privacy policy." Published only after
  verification. Backlog: CAP-091.
- **D-2026-11-28-27 One memory, scoped egress.** Memory stays one user-controlled pool across
  providers; storage is separate from permission to send a memory to an endpoint. Local-only
  memories never go to a BYOK endpoint automatically, a memory allowed for one provider is not
  allowed for all, and users can scope memories to workspaces, projects, providers or modes.
  Backlog: CAP-092.
- **D-2026-11-28-28 Downgrades revoke paid services, nothing else.** Local and BYOK stay available
  without a paid plan; managed connectors, managed Remote Control and other paid services follow
  entitlements, revoked at the effective downgrade (superseded for connectors by D-2026-12-07-04:
  Free includes connectors, so a downgrade to Free keeps them within Free's limits); every restricted operation revalidates the
  entitlement, so a paired phone does not keep managed access; pairings may stay stored; no
  conversation, memory, configuration or artifact is deleted; the user is told what changes, when
  and how to recover. Backlog: CAP-093.
- **D-2026-11-28-29 Chrome history search stays opt-in.** Keep the optional permission, the
  confirmation per search, bounded results and excluded sites; no automatic collection or sync, no
  whole-history transmission, revocable permission; wording goes to legal review before public
  release; unavailable if it cannot meet privacy and store requirements. Backlog: CAP-094.
- **D-2026-11-28-30 Computer-use grants stay session-only.** Session-only application control with
  a persistent Never Allow list for the first release; no broad persistent Always Allow. Any later
  persistent grant is narrow, revocable, visible and never authorizes destructive, financial,
  credential or sensitive-transfer actions. Backlog: CAP-094.

## Release, graph and repository hygiene

- **D-2026-11-28-31 A commercially responsible release gate.** Release blocks on genuine release
  blockers, unresolved Critical and High defects in release scope, and any defect of any severity
  that compromises security, privacy, billing, authorization, data integrity or a core paid-user
  workflow. Medium and Low otherwise do not block. Each defect is classed demo-blocking,
  release-blocking, important, post-release or optional. Capabilities outside release scope are
  unavailable to public users, never hidden defects in advertised features. Waiving a Critical or
  High release-scope defect needs the founder's explicit approval and a recorded risk; security,
  privacy, authorization, billing and data-integrity failures are never waived to ship sooner.
  Existing classifications are reviewed against evidence; nothing is closed or downgraded to pass
  the gate. Implemented in `scripts/check-audit-progress.mjs` with overrides and waivers in
  `audit/registers/release-classification.csv`.
- **D-2026-11-28-32 One code graph.** The repository's import graph
  (`docs/agent-context/generated/knowledge-graph/`) is canonical for architecture and change
  impact. Graphify is not committed as a second authoritative graph, an always-loaded rule or
  always-running hooks; it may be used as an optional personal tool.
- **D-2026-11-28-33 Demo journeys are engineering's to define.** Engineering chooses the strongest
  genuinely working journeys across the nine directions the founder gave (premium chat, model
  switching, research with citations, productivity documents, interactive artifacts, memory and
  tools, agentic tasks, local and BYOK privacy, cross-platform), defines them under
  `docs/product/` with audience, setup, models, accounts, synthetic data, expected behaviour,
  visual bar, pass criteria, dependencies and evidence, prepares web demos first and never fakes
  responses, tool runs, progress or capabilities. Backlog: CAP-095.
- **D-2026-11-28-34 Trust boundaries are enforced, not described.** The widened boundary in
  `AGENTS.md` section 6 gets architectural enforcement, regression tests and controlled network or
  integration checks for search, embeddings, telemetry, analytics, crash reports, fallbacks,
  connectors, storage, sync and gateways; no claim of enforcement without evidence. Backlog:
  CAP-096.
- **D-2026-11-28-35 No developer paths, no private-memory sources.** Product source, tests, builds
  and procedures never depend on a developer's home directory (enforced by
  `check:developer-paths`), and repository documentation never cites an agent's private memory as
  its source.
- **D-2026-11-28-36 Priorities.** First a premium web experience on GPT and Claude models compared
  against the leaders, reusing evidence; then Mobile and the other surfaces; demos as early as
  possible; resolve genuine release blockers and recommend launch once the release scope is
  verified locally. Provider, region, infrastructure and deployment flexibility is preserved; GPT
  and Claude set today's quality bar, not a permanent dependency.
