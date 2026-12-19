# Production deployment handoff, 2026-09-19

> Checked 2026-12-12 against origin/main 241fadb64b. Historical record as of 2026-10-01, not a list of open work. Its release ledger, CI findings and migration log are dated evidence; the production version and migration state must be read from the deployment platform and the applied-migration record, not from this file. Open owner actions live in `audit/decisions/founder-actions.md`, open defects in `audit/registers/known-flaws.md`, and open launch gates in `audit/blockers/`.

Status: BLOCKED
Owner: Release engineering
Last updated: 2026-10-01

## Scope

Integrate the intended local repository work, validate the exact release commit,
apply required database and production configuration changes through the
repository-owned release path, deploy the website and its required services,
prove `https://agiworkforce.com` serves the resulting commit, and hand the
release to a separate comprehensive production QA session.

## Main push completed, 2026-09-20

A normal `git push origin HEAD:main` with all hooks enabled advanced remote
`main` from `cc85ac9fc1d9d1ea99f7bd55216ced6791a30a70` to `833c6d336`.
The complete operability guard chain passed in the isolated pre-push checkout,
including migration dependencies. This includes the application changes and
production migration evidence. Documentation follow-up reconciles the remaining
production queue; no deployment or new launch approval is claimed.

## Production migrations applied, 2026-09-20

The owner explicitly authorized production migration apply after the blocked main
push. Production branch `br-round-firefly-apm79pdx` in Neon project
`wispy-star-10666975` advanced from 0248 through **0273** using the canonical
runner with `apply --target production --confirm-production`. Source baseline:
`ca20f3add935fcb139ce196ba2986b38d328898f`. All 25 migrations committed;
`verify` reports **273 applied, zero pending, zero checksum drift**. A separate
Neon MCP query independently confirmed the ledger count and maximum sequence.
No applied SQL file was edited. The production high-water mark now records 273;
allowlist entries for these now-applied migrations were removed. All 48 migration
runner, SQL guard and dependency guard tests passed after recording the verified
production state; the migration dependency guard is now green.

Recovery and rehearsal evidence:

- Pre-migration snapshot: `snap-empty-salad-appydyvx`, named
  `pre-migrations-0249-0273-20260920`, created at 2026-09-20T05:47:19Z.
- Private local PostgreSQL17 custom archive:
  `/Users/siddhartha/.local/share/agiworkforce-recovery/20260920-migrations/production-before-0249.dump`.
  Mode 0600 in a 0700 directory; SHA-256
  `21a60d24b7da50489c7d5aba4d5b843d8ab52ce67d52505a4d088947c74e53ec`.
  `pg_dump` succeeded and `pg_restore --file=/dev/null` read the entire archive
  successfully. This validates readability, not a completed archive restore drill.
- Fresh production clone `br-super-union-apo0em76`, named
  `codex-migration-rehearsal-20260920`, applied the same 25 files and passed
  canonical verification. It was deleted on 2026-10-01 with the owner's
  explicit approval during the cleanup of 24 oldest non-production branches.
  The pre-migration snapshot was retained separately at the 2026-09-20 checkpoint.
- Thirteen read-only checks passed on both clone and production: ledger head,
  activation backfill and timestamps, plugin version backfill, automation event
  non-null IDs, forced RLS and unique index, three permission-based policies,
  inactive member permission denial, feature-flag constraints, nullable audit
  secret, custody trigger and activation index.
- A rolled-back synthetic transaction on the clone verified active-owner access,
  suspended-member denial, direct custody-delete refusal and workspace-cascade
  deletion. No synthetic mutation was run against production.
- The first policy probe named the wrong three policies; after matching the
  actual 0267 definitions, all three passed. No migration was changed to satisfy
  the probe. Sanitized runner logs and probe SQL are retained with the archive.

Jev selected the backup/rehearsal/apply approach with confidence 1.0. The database
recovery safeguards cover this database-only operation. The independent
object-storage backup gap remains open for application promotion; this operation
is neither a production deployment nor a reversal of the historical GLOBAL NO-GO.

## Main push attempt, 2026-09-20

The owner explicitly requested all current changes on `main`. The 74-path working
tree was committed as `1cec706bc`; the live erasure test adapter repair is
`053729ff8`. A normal `git push origin HEAD:main` was attempted with hooks enabled.
The isolated pre-push checkout rejected the direct PostgreSQL import in the live
erasure test; it now uses the canonical data-layer adapter. Subsequent guard runs
also corrected a QA evidence model literal to a catalog reference, used the
user-scoped connection for free-quota workspace policy evaluation, and preserved
real transitive exports in the quota-route test mocks.

Affected verification: 289 tests passed, with one live database test intentionally
skipped unless explicitly configured. The adjusted erasure suites then passed nine
tests (one live skip), and the adjusted quota route passed nine tests. Secret
scanning, pre-commit checks, the boundary guard, model-literal guard and RLS guard
passed. The remaining operability sequence reaches the migration-dependency
blocker; no hook or safety policy was disabled.

A fresh Vercel production environment pull returned empty database URL values, so
it could not establish the database status. A subsequent read-only Neon MCP query
against the production branch confirmed **248 applied migrations, maximum sequence
248**. Migrations 0249 through 0273 were unapplied at that attempt; the later apply is recorded above. The independent
object-backup prerequisite recorded below remains unresolved. Production migrations
were not applied during that earlier attempt. Remote `main` then remained `cc85ac9fc1d9d1ea99f7bd55216ced6791a30a70`;
no production deployment or successful push is claimed.

## Release ledger

| Item                   | Current evidence                                                                                                                                                                                                                             | State                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Local candidate        | `codex/website-launch-preparation-20260919`; integration commit `c4097d64ad20ba65c29e7d337ae5da6814352cde`, corpus/evidence commit `9c465d7c736c5ce47e6537b4a9ea5d9a2a0d7eb8`, pre-push candidate `978cc12daaf244059c3dc243d114d7c9541163e7` | Application changes and migration evidence pushed to main at 833c6d336; all 759 original paths are classified in the inclusion inventory |
| Remote `main`          | `833c6d336`, normal push confirmed on 2026-09-20                                                                                                                                                                                             | Full local pre-push chain passed; exact-SHA CI and deployment still need separate verification                                           |
| Production web         | `/api/version` reports `eb09a3242df1e003d72702ff6b51b5f641412440` in `production`                                                                                                                                                            | Healthy response, but behind both remote and local `main`                                                                                |
| GitHub protection      | Branch protection endpoint returns `404`; repository rulesets list is empty                                                                                                                                                                  | No enforced protected merge process is configured                                                                                        |
| Production deploy path | `.github/workflows/deploy-production.yml`                                                                                                                                                                                                    | Requires successful push-triggered `CI` for the exact `main` SHA and the same-SHA staging verdict                                        |
| Database release path  | staging applies pending migrations; production verifies the ledger before deployment                                                                                                                                                         | Production verified through 0273 on 2026-09-20; zero pending migrations and zero drift                                                   |
| Production smoke       | Not started                                                                                                                                                                                                                                  | Requires the deployed exact SHA; interactive model smoke must use Luna                                                                   |

## Inclusion inventory

The local release candidate reconciles three distinct sets so none is silently
lost:

1. Sixteen local commits already on local `main` but not on `origin/main`.
2. Tracked staged and unstaged edits across CLI, desktop, browser and VS Code
   extensions, mobile, web, shared contracts, documentation, package metadata,
   and repository guards.
3. Untracked implementation, tests, migrations `0267` and `0268`, guard scripts,
   Jev routing support, and temporary audit material.

The first complete status capture contained 108 tracked paths with a net diff,
two partially staged formatting-only paths whose staged and unstaged changes
cancel, and 57 untracked paths. Every path will be classified as included,
repaired before inclusion, or withheld with a reason before the candidate is
pushed. Secrets, local environment files, caches, generated build output, and
temporary audit evidence will not be added merely because they are present.

The final consolidation accounted for every path in the release inclusion
inventory of 2026-09-19 (deleted 2026-10-23; see git history): 759 paths, consisting of
614 modifications, 134 additions, and 11 audited deletions. The total includes
the manifest itself, the final secondary-audit comment correction, and the
support-corpus formatter exclusion. No untracked path remains. The deletions are
the unused or self-only abstractions explicitly described below; none was
removed merely to make a check pass. After staging, `git diff --cached --check`
and the repository secret scan passed over 13,324 working-tree files and all 18
credential formats.

The repository-required Jev decision selected `release_branch_pr` with 0.99
confidence. The decision was bounded to the observed facts: `main` has no
branch protection or ruleset, the working tree must be preserved, and the
production workflow accepts only an exact-SHA successful `main` CI run. No
action was delegated to Jev.

## CI/CD evidence

The latest remote `main` CI run is
[35377587072](https://github.com/siddharthanagula3/agiworkforce/actions/runs/35377587072)
for `cc85ac9fc1d9d1ea99f7bd55216ced6791a30a70`; it failed. The failing lanes
include repository guards, JavaScript tests, contracts, security scanning, and
the default-feature Rust lane. Separate required or release-relevant workflows
also failed, including Repo Operability, Priority Level 1, Desktop E2E, and the
offline AI eval harness. These are evidence of the baseline only, not evidence
for the final candidate.

Exact final-SHA workflow names, run URLs, conclusions, deployment IDs, migration
IDs, and production proof will be added here as they become available.

The push of exact candidate `978cc12daaf244059c3dc243d114d7c9541163e7`
ran `check:llm-operability` in the repository's isolated pre-push worktree. All
earlier gates passed through provider-adapter ownership. The run then failed at
`check:migration-dependencies`, which correctly found application references to
unapplied migrations 0249 through 0273 while the production high-water mark is 0248. Husky rejected the push before network transfer; the remote release
branch and pull request therefore do not exist. This is not bypassed or
allowlisted. Promotion can resume only after the backup prerequisite below is
met, production migrations are safely applied and verified, and the recorded
high-water mark advances to 0273.

Local repair loop evidence so far:

- `check:llm-operability` identified and the release repaired a stale generated
  agent-context index, a stale mobile reachability allowlist entry, a local Git
  exclude pattern that hid a tracked checklist, an obsolete CI-guard ownership
  assertion, an incomplete Vitest mock, raw plan-tier comparisons outside the
  canonical billing catalogue, hardcoded invitation-email colours, and Rust
  formatting drift.
- Targeted lifecycle-route tests: 11 passed.
- Targeted billing/document metadata tests: 50 passed.
- Targeted notification/job-handler tests: 34 passed.
- The original full operability chain passed once after those focused repairs.
  A secondary audit then found that `check:migration-dependencies` recognized
  only four of the twenty pending migrations because it depended on optional
  prose in migration headers. The guard now discovers every numbered migration
  above the production high-water mark, including untracked migrations. Its
  self-tests and the five newly CI-wired safety guards pass; the complete chain
  now correctly remains red until production advances from 0248 through 0273.
- Repository-wide type checking initially found three web errors. Two were
  repaired at their canonical type boundaries; an otherwise undefined and
  unused `pullRequestLifecycle` webhook field was a two-line orphan with no
  parser, consumer, test, commit history, or checklist owner and was explicitly
  withheld instead of inventing production behavior. The web typecheck now
  passes, as do 26 billing-catalog tests and 54 focused web tests. A subsequent
  `pnpm typecheck:all` completed with all 62 workspace tasks successful.
- Commit-by-commit secondary review found two defects that the original green
  suites did not exercise. Custodian legal-hold creation now runs the parent and
  child writes in one transaction, with 56 focused retention/erasure tests
  passing. Audit-stream delivery previously signed with `SHA-256(secret)` even
  though the customer was shown `secret`, making independent verification
  impossible. Migration 0269 adds tenant-bound authenticated ciphertext for the
  usable HMAC key; the hash remains only a fingerprint, legacy rows fail closed
  pending rotation, 56 focused SIEM tests pass, and the web typecheck and Neon
  migration guard pass.
- The browser/computer-use secondary review found that the desktop audit trail
  was only an in-process queue despite claiming durable delivery, had no
  production drain caller, and could lose an allowed action when an audit
  ticket was dropped without settlement. The repair adds encrypted SQLite
  outbox migration v82, drop-time failed settlement, stable client event IDs,
  explicit list/ack commands, an account-bound foreground delivery service,
  authenticated server ingestion, and web migration 0270 for per-user
  idempotency. Retried receipts are acknowledged without duplicating the SIEM
  stream, and desktop receipts reuse the canonical device installation ID.
  Evidence so far: 11 Rust audit tests and 6 desktop delivery/device tests pass;
  the affected web route regression suite passes.
- The CLI secondary review repaired repository-trust lookup precedence, made an
  invalid managed policy fail closed instead of silently falling back, rejected
  duplicate conflict resolutions, constrained conflict paths to actual Git
  unmerged files inside the repository, and required separate trusted-workspace
  test execution approval. An unused arbitrary developer-method bridge and its
  self-only tests were withheld rather than exposed as production behavior.
  `cargo test -p agiworkforce-cli --lib` passes: 2,716 passed, 1 ignored.
- An unused trial-entitlement persistence module and its self-only test were
  withheld: checkout never wrote or consumed it. The live canonical checkout
  trial policy remains. Three duplicate `PastChatCitation` declarations were
  replaced with one shared web type, which is rendered by the live message
  surface; web typechecking passes over the resulting consumer graph.
- The feature-flag governance fields added by the local work were accepted by
  the API but discarded by the store and had no database columns. Migration
  0271 now adds checked maturity, release-channel, availability, and owner
  columns; reads, creates, updates, and audit diffs preserve all four. The 28
  focused flag/outcome tests, Neon migration guard, and web typecheck pass.
- The route-audit registry had one undeclared mutating-looking endpoint, one
  stale exemption, and 23 declared gaps. The resumable stream endpoint is now
  explicitly classified as read-only replay, and all 23 governed mutation
  gaps now emit successful-path events for code-session and agent-run
  lifecycle, connector data/tool/permission activity, mobile purchase
  verification, plugin settings and sources, privacy requests, organization
  share grants/revocations, invitation acceptance/decline, and support action
  proposal/confirmation. The support catalog was split from its mutation
  service after secondary verification proved a one-hop audit scan could
  otherwise misclassify a read-only route. The registry contains zero live
  `gap` entries; its guard now pins the required event names for all 23 repaired
  routes. Audit coverage plus focused support tests pass 72/72, the extended
  closed-gap guard plus mobile purchase regression tests pass 48/48, and the
  complete affected-route rerun passes 124/124. One original assertion was
  corrected to distinguish the new audit write from a forbidden duplicate
  credit while retaining the no-double-credit protection.
- Search history now validates bounded integer query inputs and dates, refuses
  deletion when the active workspace cannot be served in-region, and keeps GET,
  POST, and DELETE under the same residency decision. Entitlement resolution,
  search, and residency-focused suites pass 36/36.
- The secondary implementation audit withheld test-only foundation claims that
  had no production consumer: the cache registry/namespace wrapper (none of the
  four named caches used it), model-improvement eligibility, service-network UI
  state, the local-runtime permission bridge, conversation derived-state
  declarations, provider normalization helpers, and denial telemetry helpers.
  The shared surface-capability grant was retained and is now used by the real
  capability-handshake service. Prompt DLP was also withheld because no
  production DLP scanner was registered; the existing production secret gate
  remains active, while upload DLP continues to consume findings from the real
  upload scanner. Focused policy/capability/secret suites and web typechecking
  pass after the cleanup.
- A later operability pass found that persisted past-chat citation metadata had
  no rendered consumer. `MessageBubble` now renders the canonical
  `CitationPastChats` component below project citations, its metadata contract
  names `pastChatSources`, and the message/citation regression suites pass
  111/111. Surface reachability is green for all declared product surfaces.
- The desktop audit outbox initially reached Tauri through the legacy
  production-mock shim. It now uses the hardened IPC wrapper (command
  allowlist, payload validation, rate limiting, and timeout), its focused test
  passes 3/3, and `check:production-mocks` remains at the established 187/187
  import baseline with zero test-double or canned-response findings.
- The post-repair feature baseline, hardcoded-endpoint, billing-plan predicate,
  concept-registry, provider-adapter, connector-scope, Neon migration,
  concurrent-step lease, public-share DLP, unsafe-retry, Work client-state,
  Work ownership-scope, Rust formatting, desktop wiring, and mobile colour
  guards all pass. `check:migration-dependencies` remains intentionally red and
  precisely identifies application references to migrations 0249 through 0273;
  it will not be allowlisted or bypassed and can turn green only after verified
  production application and an updated production migration high-water mark.
- The canonical 654-record audit inventory now contains one `partial` record.
  SCIM pending identities are linked during the authenticated `/api/me`
  handshake under a locked row and rechecked verified-domain boundary; the
  focused service and route suites pass 7/7 and the web typecheck passes.
  `group-and-domain-capture` was stale audit evidence: DNS ownership challenge,
  persistence, cross-organization uniqueness, settings UI, direct-member
  enforcement, and SCIM enforcement already exist, so its record is corrected
  to `built`. `cloud-code-surface` remains partial pending runtime verification.
  The production Vercel inventory names `E2B_API_KEY`, the cutover flag, and
  compute price, but Vercel deliberately omits sensitive values from an
  environment pull, so the local E2B verifier cannot consume the production
  credential. No credential value was printed or persisted.
- Additional concurrent website-launch work was reviewed before inclusion.
  It corrects an absolute CLI-approval marketing claim, makes project source
  downloads reject HTTP error bodies with retryable feedback, aligns bulk-chat
  deletion copy with the existing recoverable deletion lifecycle, and safely
  preserves actionable HTTP 400 project-quota messages while continuing to
  redact machine detail. Focused web tests pass 45/45 and unified-chat tests
  pass 65/65; associated evidence hashes match the reviewed source files.
- Linked-device listing used a valid text cast, but the same UUID-to-text
  comparison defect remained in device heartbeats and both refresh-token
  revocation paths. All three queries now compare the credential-family UUID as
  text, the regression expectations pin that SQL shape, and the focused suites
  pass 47/47.
- Project creation now resolves the effective entitlement through the canonical
  subscription-and-seat resolver. Accounts without a subscription receive the
  Free baseline, inactive paid subscriptions do not retain paid limits,
  eligible organization seats receive their workspace tier, and lookup errors
  fail rather than silently granting access. The route/resolver suites pass
  46/46 and the web typecheck passes.
- Mobile biometric effects now declare their stable gate callback dependency.
  The biometric suite passes 13/13, the mobile release-script suite passes
  51/51, mobile lint passes, and the complete repository lint gate passes all
  60 workspace tasks. A frozen-lockfile install also completed successfully.
- A fresh repository-wide `typecheck:all` completed with all 62 workspace tasks
  successful after the project entitlement repair and again after the settings
  integration below.
- Settings activity and avatar failures now pass through the shared safe error
  formatter, including HTTP status suffixes without misclassifying ordinary
  prose containing “load failed.” Contract-priced usage no longer invents
  percentage allowances and instead points to workspace usage; purchased
  credits are explicitly separated from the plan allowance. Settings-to-page
  navigation exits the settings overlay only for current-page navigation. The
  focused web suites pass 22/22, the formatter suite passes 56/56, and the web
  typecheck passes.
- Help search now aborts and discards stale response bodies when the query is
  replaced or cleared. Its focused suite passes 9/9, and help copy now reports
  the article and collection counts separately.
- The first complete `test:affected` run reached every affected workspace and
  exposed five stale mobile test expectations plus an incomplete Electron test
  harness. Four snapshots were refreshed only after confirming their diffs were
  the intended diagnostics row and accessible 44-point close control; the
  responsive wiring test now guards the new tablet/gesture owners. The Electron
  harness now supplies the display and window methods used by persisted-window
  restoration. The repaired mobile set passes 11/11 and the deep-link suite
  passes 4/4. The full affected gate must be rerun before it can be recorded as
  passing.
- A secondary live workspace-switch check found that the initial cross-workspace
  cache repair used logout-grade cleanup and erased account preferences,
  including the selected Luna model. Workspace cleanup is now separate from
  account/logout cleanup: it cancels old-scope work, removes workspace content,
  clears React Query, and preserves account model/settings state. The focused
  cache, workspace, auth, and real chat-store suites pass 50/50; the real-store
  regression resolves Luna through the generated family registry rather than a
  hardcoded model ID.
- A live data export proved three reviewed sections were always partial because
  their tables deliberately revoke `app_rls`. A narrow service-role reader now
  owns fixed, parameterized, authenticated-user queries for only
  `authentication_attempts`, `product_analytics_events`, and
  `support_handoff_sessions`, validates every row against an export DTO, and
  preserves the revocations. The same inventory check then caught two newly
  introduced user tables absent from the export; `voice_sessions` and
  `automation_audit_events` are now exported through ordinary RLS. The focused
  privacy/export suites pass 31/31 and web typechecking passes.
- Production health was falsely `healthy` when any configured core dependency
  other than Postgres was absent. Environment health now derives from every
  unready dependency classified `core`, while degradable and optional gaps
  remain named without making core health false. The public route now projects
  a safe DTO rather than exposing internal dependency IDs and exact environment
  variable names. Configuration counts represent affected core dependencies,
  not every alternative variable name, and the status-page copy describes the
  complete core configuration check. Health/readiness and authenticated health
  cron suites pass 54/54.
- Shared Library download and mutation failures, settings API-key load
  failures, and workspace spend-limit load/mutation failures no longer render
  raw HTTP status text. Spend-limit loading and failures are now visible and
  retryable instead of disappearing as an empty surface. SSO validation maps
  domain and identity-provider URL failures to user copy, marks and focuses the
  responsible field. The focused Library suite passes 68/68, settings API-key
  tests pass 4/4, workspace spend-limit and SSO tests pass 17/17, and the
  repository raw-error-to-user guard reports zero remaining findings.
- Organization-sharing project and connector selectors now show sanitized,
  retryable load failures instead of empty controls; overview failures are
  sanitized as well. Generated-file preview/download, Library artifact preview,
  chat conversation loading, the chat render boundary, memory mutations, and
  account deletion/cancellation no longer expose raw HTTP, transport, SQL, or
  trace text. Focused evidence: organization sharing 25/25, generated files
  23/23, shared Library 69/69, chat shell 73/73, memory editor 7/7, and account
  deletion/session flows 16/16. Web and unified-chat typechecking pass after
  these repairs; `git diff --check` and the raw-error guard are green.
- Artifact publishing and both shared HTML-preview renderers now pass internal
  failures through the canonical safe-error boundary. Actual-render regressions
  prove HTTP status, SQL text, and trace identifiers are absent while the
  existing publish dismissal and source-view recovery controls remain. The
  focused artifact error suite passes 3/3.
- Cold authenticated account hydration no longer lets an incomplete legacy
  store object suppress the canonical profile name or the identity provider's
  email. A single account-ID-guarded resolver now feeds both the chat footer
  and secondary application shell; it refuses to combine fields from different
  user IDs. The shared-shell actual-render regression and resolver suite pass
  36/36, including the observed `User` placeholder case.
- A live scope switch from Personal while a Personal project URL was open
  correctly denied cross-workspace data but left the browser on the now-invalid
  detail URL and rendered `Project not found`. Scope finalization now cancels
  old work, records and clears the new cache scope, then hard-navigates project,
  conversation, and Cloud Code detail URLs to their safe collection route.
  Settings and collection routes still reload in place. The workspace and
  cache-scope regression set passes 15/15.
- Conversation-list failures were losing their HTTP status before entering the
  canonical safe-error boundary, so an arbitrary 500 response body could reach
  the sidebar. Every conversation CRUD, pagination, detail, and project-list
  HTTP failure now retains its status and suppresses server body text for 5xx
  responses. The regression preserves a previously loaded sidebar while
  showing only the safe 5xx sentence; the combined conversations/workspace
  set passes 42/42.
- Legal holds, workspace roles, connector/model policy, workspace API keys,
  audit streaming, retention policy, offline sync, notebook execution, and the
  billing-portal action now use the canonical safe-error boundary rather than
  rendering caught exception text. The focused workspace, offline, and billing
  suites pass 43/43; repository-wide suites remain pending.
- A live authenticated local Enterprise-project round trip uploaded, previewed,
  and downloaded a clearly synthetic 181-byte text source with identical
  SHA-256 `c14fdfe...`. The first attempt was interrupted by a local
  Turbopack/esbuild crash; after restarting and warming the project route, the
  same round trip completed. This is local integration evidence only, not a
  production smoke result, and the compiler crash remains a harness/runtime
  reliability observation.
- The most recent `test:affected` invocation reached 57 successful of 59
  completed Turbo tasks before the desktop package failed two of 3,457 tests:
  the Electron deep-link delivery case and the danger-mode confirmation case
  each exceeded Vitest's five-second timeout during the saturated parallel run.
  Both files pass together in isolation, 7/7, with the same assertions and no
  retries. The failed Turbo invocation left the web Vitest child tree running;
  release engineering terminated that owned test tree after recording the
  result so it could not contaminate live latency evidence. This is not a
  passing affected gate and will be rerun after the remaining repairs.
- Local browser timing under the orphaned broad test run was invalid evidence:
  the loopback database path was using the Neon WebSocket provider and showed
  repeated ten-second checkout failures. A bounded dev-server restart with a
  runtime-only `AGI_DATABASE_PROVIDER=postgres` override, using the same local
  PostgreSQL URL and no environment-file change, produced a warm Enterprise
  projects reload of 384 ms. The page route completed in 86 ms; conversations
  in 296 ms; policy in 348 ms; database queries were predominantly 0–9 ms.
  `/api/me` remained the slowest warm API at 772 ms and was treated as a
  follow-up candidate rather than assumed to be database time. A second
  runtime-only experiment retained native PostgreSQL and selected the in-memory
  local KV adapter instead of the configured remote KV REST service. With no
  environment-file or remote-state change, warm `/api/me` fell to 129–208 ms,
  `/api/usage` to 41–81 ms, notifications to 38–86 ms, and projects to
  44–102 ms. This isolates the largest local delay to serialized remote-KV
  request-context reads; production cache latency still requires measurement
  after deployment. The remaining identity-provider lookup is about 100 ms
  locally, so the release does not risk changing JIT/SCIM semantics solely to
  optimize this development path.
- Mobile live validation found two independent layout defects. Opening an
  account action from the navigation drawer could leave both the drawer and a
  second modal mounted; the shell now closes the drawer before settings,
  workspace management, feedback, shortcuts, upgrade, search, and destructive
  account overlays. The resulting Settings dialog occupies the 390 px viewport
  without negative offset or clipping. The workspace administration sidebar
  also pushed mobile content below a 986 px static rail. It is now a compact
  44 px disclosure below `md`, retains the full desktop rail at `md` and above,
  closes on navigation or pathname change, and restores focus to its visible
  summary. Focused shell/navigation tests pass 41/41, with an additional live
  390-by-844 verification of the repaired settings overlay. The restrained
  neutral/AGI-blue treatment and compact disclosure follow the repository's
  product experience contract and mobile-layout guidance rather than creating
  a new visual system.
- Connector-list and delegation mutation failures could still expose browser
  wording such as `Failed to fetch`, and the existing guard missed `.ts`,
  multiline expressions, and direct `mutationError.message` sinks. The guard
  now parses TypeScript and TSX syntax, recognizes user-facing state and toast
  sinks, preserves authored domain messages, and reports zero remaining raw
  error flows. The repair also cleared the real findings it exposed in shared
  directory/settings UI, notebook and artifact-index state, billing detail
  loads, video cancellation, and desktop clipboard feedback. Guard self-tests
  pass 16/16, focused web regressions pass 85/85, and affected shared UI suites
  pass 117/117. No findings were baselined or allowlisted.
- The workspace console disclosure was independently exercised after the first
  repair. Route selection initially left native `details` open and continued
  to displace the destination page. The final implementation collapses it both
  on link activation and pathname changes and moves focus to the updated,
  visible summary; the route-change regression is included in the 85-test web
  batch above. A separate 390-by-844 help-page pass found no horizontal
  overflow or clipped main content and kept all 18 collections, 41 articles,
  support actions, and footer accessible.
- A second live settings pass found that the account-deletion row and action
  labels described immediate irreversible deletion even though the API records
  a 24-hour schedule with self-service cancellation. The row now names the
  delay and cancellation window; the confirmation action says `Schedule
deletion` / `Scheduling…`; the destructive-data detail remains explicit.
  The India privacy copy was corrected to match the existing cancellation
  endpoint. The deletion/cache-focused batch passes 6 files and 71 tests.
- The reviewed privacy export returns an account archive across 38 sections,
  not only conversations. Its row now says it downloads account data as JSON
  and warns the user to store the file privately; behavior is unchanged and a
  rendered-copy regression pins the scope.
- Live Security activity exposed internal resource labels, UUIDs, and audit-log
  formatting. The filtered audit route now reuses the canonical server-side
  activity presenter, drops unknown internal rows, and returns only a human
  sentence, a coarse device label, the event filter key, and time. Raw IPs,
  paths, detail objects, resource labels, and resource IDs do not cross the
  response boundary. The route fetches one extra raw row so pagination remains
  available even when a displayed page drops an unknown row. Its route,
  presenter, hook, component, export-copy, and cache-policy batch passes 8
  files and 66 tests.
- Sensitive response caching now has one maintained route inventory, dynamic
  path matching, and a central response boundary that sets `private, no-store`
  without overriding a route-owned public policy. OAuth start/callback,
  account deletion, data export, CSRF, GitHub installation, and the audit-log
  routes are explicitly protected; focused success, error, rate-limit,
  dynamic-route, and public-policy preservation checks pass. The inventory is
  still undergoing a complete authenticated-GET reconciliation before the
  repository-wide gate is rerun.
- Reissuing an Enterprise SSO domain challenge previously replaced the DNS TXT
  value directly from a button click. It now uses the shared confirmation
  surface and states that the current TXT value stops working immediately and
  must be replaced in DNS. Cancelling performs no request; the endpoint and its
  active-connection refusal are unchanged. Both SSO panel suites pass 21/21.
- The complete post-repair focused run passes 216/216 web tests, 4/4 shared-UI
  tests, and 59/59 unified-chat tests. Web, shared-UI, and unified-chat
  typechecking all pass. The authenticated-GET cache guard found the model
  catalogue's explicit `private` 15-second policy as the only intentional
  non-`no-store` case; every standalone authenticated GET outside cron now has
  an explicit response boundary, credentialed API responses handled by the
  common gateway fail safe to `private, no-store`, and cron responses receive
  the same policy from deployment headers. The cache/GitHub callback set passes
  21/21 and the standalone cache guard passes 7/7 after typechecking its
  instrument.
- A machine-readable full web run against the exact staged tree completed
  22,808 tests: 22,748 passed and 55 failed across 18 files. The failures are
  now fully enumerated rather than inferred from truncated terminal output.
  Shared clusters include stale auth/database mocks for `/api/me` and routing
  preferences, source-inventory guards, GitHub webhook source assertions,
  retention-matrix drift, and changed memory/citation result shapes; isolated
  route and component failures are being reproduced independently before
  repair. This run is failure evidence, not a passing gate.
- Independent live verification passed the 390-by-844 Notifications settings
  layout with no pane or document horizontal overflow, and confirmed the
  mobile project action menu remains entirely within the viewport with all six
  actions accessible.
- Independent live verification initially appeared to show inert dictation
  controls, but secondary instrumentation disproved a product-handler failure.
  During active microphone capture, Playwright, coordinate, keyboard, and CDP
  input all produced zero native events anywhere in the renderer, including on
  an unrelated navigation control. A renderer-native `button.click()` reached
  document, strip, and button capture listeners and immediately moved the real
  composer from recording to transcription and then its safe empty-audio
  error. The isolated dictation/store set remains green at 25/25. Physical
  stop/Escape behavior is therefore unverified in this browser harness, not a
  code defect proven by the earlier automation result.
- Opening the API-key creation dialog emitted React's render-phase update error
  through the shared form controller and measured about 540 px wide in a 390
  px viewport, clipping the name input and scope controls. Form validity now
  uses a leaf `useFormState` subscription instead of subscribing the manager
  during controller render. The dialog has an explicit viewport width bound,
  compact mobile padding, shrinkable content, and wrapping actions. The focused
  suite passes 5/5, including clean-console and narrow-width contract checks.
- The scheduled-task picker presented 375 manual models even though only 22
  are Managed Cloud schedule eligible at the broadest plan. UI and server now
  share a schedule-model helper derived from the canonical `web/cloud-chat`
  runtime profile, chat-capable model types, and current subscription tier.
  Create and update enforce that same result server-side. An existing
  ineligible stored value remains visible as a disabled option during edit and
  is allowed only when unchanged. The schedule UI/service/policy/API focused
  batch and API-key batch pass 118/118; the web typecheck passes. No key or
  schedule was created during the live checks.
- Secondary live verification across Free, Basic, Pro, Max 5x, Max 15x, and
  Enterprise then exposed two additional schedule entitlement defects. Free
  showed create/template controls even though the canonical limit is zero, and
  the project-scoped schedule page omitted the caller's tier and therefore
  under-entitled every paid project as Free. The page now derives creation and
  read-only state from `getPlanMaxScheduledTasks`, preserves historical schedule
  viewing while replacing Free mutation entry points with upgrade guidance,
  and passes the real billing tier into the project surface. The create API
  checks a zero plan limit before the workspace feature gate and exposes the
  canonical safe quota message instead of generic `Access denied`. The focused
  schedule/API/project batch passes 63/63; a fresh full web run remains pending.
- The independent cache-isolation audit found four more account/workspace
  cleanup gaps after its first focused 27/27 pass: module-level model-favourite,
  connector-list, and connector-capability caches had no centralized reset;
  the persisted voice-session store was not registered for account cleanup;
  and workspace cleanup omitted sidebar-unread and steps-card keys. Central
  account/workspace cleanup now invokes the scoped invalidators, account cleanup
  resets and clears the voice-session store, and workspace switches preserve
  account preferences while removing workspace-bound keys. Both promise caches
  use generation fencing so an old account's late response cannot repopulate a
  cleared cache. The focused repair set passes 71/71 locally; the independent
  verifier's overlapping set passes 82/82 plus focused ESLint, and live
  Enterprise-to-Personal-to-Enterprise isolation preserved only the correct
  projects. Full web typechecking passes after the repair.
- The fresh complete web rerun after clearing all 18 previously failing files
  is green: 6,905/6,905 suites passed; 22,817 tests passed, five were explicitly
  pending, and zero failed. This machine-readable result covers 22,822 tests in
  `/tmp/agi-web-results-20260919-rerun.json`. Two later live findings were then
  repaired, so their focused evidence is recorded separately and another final
  broad gate remains required for the release commit.
- A direct schedule-page reload briefly presented the Free upgrade gate while
  the billing store was still hydrating, and an earlier transition could pass
  an undefined tier into model normalization. Global and project schedule
  surfaces now render a neutral schedule-access skeleton until billing loading
  finishes and the store is initialized. The six-file schedule/TOTP focused
  batch passes 73/73; independent live reload showed the skeleton, no false
  upgrade CTA, and the resolved Enterprise manager. No schedule was created.
- Live authenticator setup exposed a present but invalid 48-byte
  `TOTP_ENCRYPTION_KEY`: the startup check accepted presence, while the
  encryption boundary later rejected its shape and the UI reduced the failure
  to generic copy. A shared TOTP keysource validator now owns the envelope and
  startup rules, including repeated-character and single-byte constraints.
  Setup configuration failures return a safe 503 and the UI explains that
  authenticator setup is temporarily unavailable without exposing secret or
  environment details. The same independent 73/73 run covers startup,
  envelope, route, and rendered-client behavior. Successful enrollment was not
  initiated during verification.
- Independent live account export completed end to end and produced a 19,583
  byte JSON archive with 36 top-level sections. Its completeness status was
  `complete`; unavailable, truncated, and skipped collections were empty; the
  tested credential-key denylist found no matching paths. The privacy and
  rights pages now describe reviewed export scope and the explicit completeness
  record instead of claiming an open category gap, while naming intentional
  exclusion of live secrets, credential verifiers, and product-internal cost
  ledgers. The rights-request email input now matches the API's 254-character
  boundary. The historical `enterprise_waitlist` purpose ID remains compatible
  with stored consent records, but its copy now states that organization, SSO,
  SCIM, audit export, and retention controls are already live for entitled
  workspaces. Privacy, consent, and waitlist regressions pass 51/51.
- The remaining public waitlist and Enterprise language was reconciled with the
  live product: CTAs now offer a contract-access discussion rather than saying
  Enterprise has not opened, while the consent purpose identifier remains
  stable for stored records. The API docs, web and mobile marketing surfaces,
  desktop and CLI pages, sitemap, privacy pages, FAQ, form success states, and
  platform-availability description use the same distinction. Focused legal,
  consent, marketing-copy, and waitlist verification passes 136/136; a source
  search leaves the retired wording only in negative regression assertions.
- A second machine-readable complete web run then passed all 6,913 suites:
  22,828 tests passed, five were explicitly pending, and zero failed out of
  22,833 total. The result is recorded at
  `/tmp/agi-web-results-20260919-final.json`. This run includes the schedule,
  TOTP, privacy, and cache-isolation repairs, but predates the later waitlist
  wording, chat-persistence optimization, and project-detail resolution fix;
  focused tests cover those deltas and one final complete release-tree run is
  still required.
- Independent local Luna timing separated product admission from provider
  latency. A warm turn spent about 3.5 seconds in the user-message persistence
  request before inference; a retry without that save reached visible content
  in 7.35 seconds, with about 1.8 seconds in authenticated request admission
  and the balance primarily upstream time-to-first-token. The message route
  was performing an unconditional `count(*)` after every user insert only to
  detect the first title. Conversation activation now supplies that decision
  atomically, so later turns skip the count and title work; the count remains a
  compatibility fallback only when migration 0268 is absent. First-message,
  compatibility, and later-message regressions pass.
- Direct project URLs previously rendered a definitive `Project not found`
  result from only the first 50-item list page, and an intermediate repair could
  remain on `Loading project` forever because its effect cancelled its own
  result. The final path waits for account-scoped list hydration, performs one
  canonical `GET /api/projects/:id` detail lookup when the target is absent,
  distinguishes confirmed 404 from a retryable sanitized failure, and inserts
  a remotely resolved project into the shared store without duplication.
  Detail, true-404, failure/retry, organization-share, chat-activation, TOTP,
  and startup-validation regressions pass 48/48; the web typecheck passes.
- Independent mobile Enterprise verification traversed all 14 workspace routes
  at 390 by 844 without horizontal overflow, clipped primary content, or raw
  error text. Separate local performance diagnosis found nine orphaned Next.js
  telemetry/esbuild processes consuming about 0.8 GB after earlier loaded runs;
  only parentless orphan processes were stopped. A clean local billing route
  then reached visible readiness in 1.266 seconds, with organization,
  preferences, and billing requests at 298 ms, 329 ms, and 516 ms. This is
  local toolchain/runtime evidence, not production latency evidence.
- Independent post-repair project/chat verification passes 16/16. An old,
  inaccessible project URL now settles to a final `Project not found` state in
  about three seconds rather than remaining on `Loading project`; a current
  Enterprise project renders its heading and composer. A labeled Luna
  conversation recorded 1,516 ms to create the conversation, 407 ms to persist
  the first user message, and 1.7 ms from that save response to the LLM request.
  The provider then returned `provider_billing_exhausted`; the UI rendered its
  recovery state and did not attempt a substitute provider. The failed
  assistant record persisted in 393 ms. These are local samples, not production
  latency certification or a successful model-response smoke.
- The final complete release-tree web run retained its machine-readable red
  result rather than hiding it: 6,914 suites contained 22,828 passing tests,
  four failures, and five pending tests. The four failures were two legacy
  auto-title assertions that still modeled the retired message-count decision
  and two generated support-corpus drift checks after reviewed Help changes.
  The title tests now model the activation update's affected-row result, the
  corpus was rebuilt through `build:support-corpus` to 41 documents / 215
  chunks, and the activation, corpus, and project-detail rerun passes 4 files /
  48 tests. The original red result remains at
  `/tmp/agi-web-results-20260919-release-final.json` with SHA-256
  `8b4b80a5eafb626d0cacf8d0fa1d877a3589b9aafed4bb9839511a8505806a42`.
- A separate evidence-freshness audit found 15 stale source-hash references
  across 13 dependencies. Every dependency was revalidated before its hash was
  refreshed: the dependency-focused web pass is green at 191 files / 1,780
  tests, and the complete shared UI package is green at 69 files / 500 tests.
  All 59 source/dependency hash references in the four launch evidence files
  now match the current bytes. The evidence retains its limits: no hardware
  audio, downloaded export-byte inspection, provider generation, or production
  behavior is inferred from those deterministic tests.
- The latest repository-wide lint and typecheck gates are green: `pnpm lint`
  completed 60/60 workspace tasks and
  `NODE_OPTIONS=--max-old-space-size=8192 pnpm typecheck:all` completed 62/62.
  Reference integrity now recognizes the two absolute support links; model-ID
  literal and incomplete-mock guards pass after fixture repairs. Every
  post-migration operability guard checked independently is green, including
  feature baseline, endpoints, plan predicates, concepts, adapters, connector
  scopes, concurrent leases, public-share DLP, unsafe retry, Work state/scope,
  Rust formatting, Tauri wiring, and color tokens. The only intentionally red
  operability gate is migration dependency ownership while production remains
  at 0248 and the candidate contains 0249–0273.
- A subsequent complete affected-workspace run is green at 60/60 Turbo tasks.
  Its web lane passed 2,166 files with three skipped and 22,832 tests with five
  skipped; mobile passed 423 suites / 3,850 tests; desktop passed 3,457 tests;
  and unified chat passed 2,035 tests. Priority-level-one and security tiers,
  extension lint, the 25-test webview suite, CLI wrapper tests, and the 14-test
  migration-runner suite also pass. The exact affected build is green at 47/47
  tasks, and Chrome zip plus VS Code VSIX packaging completed successfully.
- The final affected-workspace rerun completed 60/60 Turbo tasks. Its web lane
  passed 2,166 files with three skipped and 22,841 tests with five skipped.
  `test:l1`, `test:security`, extension lint, the 25-file / 221-test webview
  suite, the two CLI wrapper tests, and all 14 migration-runner tests also pass.
  Chrome packaging passed with the repository's checked-in, non-routable CI
  fixtures and verified a Manifest V3 archive with 279 entries; VS Code
  packaging produced the expected 0.3.0 VSIX. No package artifact was added to
  Git.
- A later affected-build invocation with Node's default heap reached 46/47
  tasks, then the web TypeScript phase exhausted its approximately 4 GB heap.
  This matches the repository's documented requirement for an 8 GB heap and is
  not recorded as a pass. A first 8 GB retry was externally terminated before
  diagnostics; the isolated exact web build was then rerun with
  `NODE_OPTIONS=--max-old-space-size=8192` and passed: compilation, TypeScript,
  page-data collection with nine workers, and 381/381 static pages. The only
  output was the two existing nonfatal Turbopack dynamic-filesystem tracing
  warnings in `lib/services/audit-coverage/sweep.ts`.
- To keep final verification trustworthy on a 16 GB host, release engineering
  stopped one stale local Next development tree, two orphaned build helpers,
  and one overlapping repository typecheck process group after that process
  reached about 4.2 GB RSS. No Codex, system, or unrelated user process was
  terminated. The full repository typecheck had already passed 62/62 tasks;
  the interrupted duplicate is not reported as validation evidence. macOS
  subsequently reported 80% memory free with no material repository worker
  left running.
- Rust verification is green for the complete desktop library (5,353 passed,
  31 ignored), the CLI library/binaries/integration/doc tests (2,716 library
  tests passed, one ignored), the remaining non-desktop/non-CLI workspace
  libraries, and the app-server/protocol pair. `cargo fmt --all -- --check`
  passes. The release also found that the documented Clippy command was not
  enforcing ordinary Rust warnings because the desktop root allowed warnings;
  the crate now denies warnings, ten real findings were repaired, and the exact
  `cargo clippy -p agiworkforce-desktop -p agiworkforce-cli --lib -- -D warnings
-D unsafe-code` invocation is green without warnings.
- Independent source verification found seven public-contract defects that the
  prior claim tests shared as premises: Desktop was advertised with Local and
  BYOK despite the public Electron dispatcher rejecting those commands, an AGI
  managed gateway key was called provider BYOK, unreleased surfaces were written
  in the present tense, human support was guaranteed without an operational
  source, and Help overstated its search corpus. Repair covered public pages,
  support sources and its regenerated 41-document / 215-chunk corpus, current
  canonical documentation, and all 12 pricing/auth/v3 locale sets. A second
  pass then caught legacy master-password, SQLCipher, local-SQLite, and Desktop
  BYOK statements in privacy, terms, trust, subprocessors, permissions, and
  translated pricing copy. Those are repaired against the Electron dispatcher,
  CLI OS-keyring implementation, and CLI JSON/JSONL session store. The claim
  guard now inspects those executable owners and every translated pricing file;
  its focused public-claim/SEO/help/connector rerun passes 7 files / 209 tests.
- The final independent read-only pass then found residual current-document
  contradictions rather than accepting the website copy in isolation: README
  and canonical architecture/product/decision documents still described the
  retained Tauri shell as the public Desktop, exposed its Local/MCP capabilities
  as shipped, or implied Basic availability on unpublished clients. Those
  documents now distinguish the public Electron shell, released CLI, and
  retained internal Tauri code. Four obsolete Desktop-reference allowlist
  entries were removed instead of retained as debt. The independent full
  refresh is clean with no actionable claim findings, 41 source fingerprints,
  32 Desktop dispatcher tests, 281 public-claim tests, 305 privacy/legal/support
  tests, 11-locale i18n parity, the complete document check, and residual scans
  passing. It found one stale non-rendered test comment repeating the retired
  local-Mac-model claim; that comment was corrected, its 21-test suite passed,
  and a read-only delta refresh confirmed all other 40 fingerprints unchanged
  and no remaining exact retired phrase. The first release commit's formatting
  hook then changed the privacy-page and generated-corpus bytes. Their prior
  staged blobs were recovered from Git object storage: repository Prettier
  converts the prior privacy source byte-for-byte to the committed source, so
  that delta is proven formatting-only. The corpus was semantically equal but
  failed its byte-level drift guard; it was regenerated canonically to 41
  documents / 215 chunks, and `.prettierignore` now leaves its exact
  generator-owned serialization intact. The 116-test privacy/support set and
  `check:support-corpus` pass. The final independent report is
  `/tmp/agi-public-claims-audit-final-refresh-5.json`, SHA-256
  `50eaceabba18579676887f01d2352bb5d460e0f964324fde044ea24db412135d`;
  its full predecessor is `/tmp/agi-public-claims-audit-final-refresh-2.json`,
  SHA-256
  `fe308995524ccc1acfc4b28fecc228531840efaa9352a6e6d818c5ec329a721d`.
  `audit/prior-audits/website-launch/evidence/public-claims.json` preserves both results
  and their limits: source-claim reconciliation does not prove production
  deployment, provider execution, or browser behavior.

## Production configuration and dependent services

No production configuration mutation has been performed in this release task.

- Vercel project `agiworkforce` (`prj_vDA7A5nZakjYscIsc47JyGqek3Ea`) is linked
  to team `team_QAqU2q6NTV4xxn971rfTy1F4`.
- The production variable inventory contains database, Redis/KV, Clerk, Stripe,
  E2B, managed model-provider, and primary Cloudflare R2 keys. Vercel's CLI
  exports ordinary variables but omits values classified as sensitive, so a
  local environment-doctor run cannot validate those hidden secret values.
  Their runtime behavior must be checked on the deployed artifact.
- Cloudflare account `3c4f35af67459cbabbccb783f232fad9` is reachable through
  the authorized Wrangler session. It currently contains only the primary
  `agiworkforce-media` and `agiworkforce-media-private` buckets.
- The five required `AGI_STORAGE_BACKUP_*` variables are absent and no separate
  backup bucket or independent, scoped credential exists. Reusing the primary
  R2 credential or creating a second same-region bucket would not satisfy the
  repository's independent/cross-region recovery contract. The hourly backup
  route therefore remains a truthful 503 and production promotion is blocked
  until a separate target and credential are provisioned and verified.

## Database and recovery

No production mutation has been performed in this release task.

- Neon project: `wispy-star-10666975`, production branch
  `br-round-firefly-apm79pdx`, PostgreSQL 17.
- Point-in-time history retention reported by Neon: 21,600 seconds.
- Disposable restore drill at `2026-09-19T07:37:44.535Z`: PASS. The five core
  tables were readable with expected row counts and branch
  `br-delicate-art-apx5p39k` was deleted. A branch listing confirmed only the
  production branch remained.
- Production migration ledger before the release repair: 248 applied, 20
  pending, zero drift. Migrations 0269 through 0273 were subsequently added
  to repair the audit-stream signing-key, automation-receipt idempotency, and
  feature-flag governance persistence defects, require active membership for
  organization authorization, and permit e-discovery rows to follow a verified
  organization-erasure cascade, so the candidate now has 25 pending files.
  The final pending range is
  `0249_background_job_worker_fencing_and_cancellation.sql` through
  `0273_ediscovery_cascade_delete.sql`.
- Production-shaped upgrade rehearsal on disposable branch
  `br-floral-moon-apfyzl61`: all 20 migrations applied, `verify` reported 268
  applied / zero pending / zero drift, and the branch was deleted.
- Rehearsal invariants: zero conversations with a user message remained
  unactivated, zero plugin entries lacked a matching version row, all three
  permission-based admin read policies were present, and the conversation
  activation partial index existed.
- The slowest rehearsed migration was 0268 at 351 ms on the current
  production-sized branch. This is evidence for the observed data volume, not
  a universal lock-time guarantee.
- A fresh rehearsal including the three repair migrations ran on disposable
  branch `br-ancient-lake-apnb2oio`, cloned from production. It began at 248
  applied / 23 pending / zero drift; all migrations 0249 through 0271 applied,
  and verification ended at 271 applied / zero pending / zero drift. The
  slowest migration remained 0268 at 368 ms; 0269, 0270, and 0271 completed in
  166 ms, 179 ms, and 177 ms respectively at the observed production data
  volume.
- Post-rehearsal schema evidence: the automation client-event index is unique
  and valid; its table has forced RLS and one policy; no automation row has a
  null client event ID; the encrypted audit-secret column exists and remains
  nullable for legacy rotation; all four feature-governance columns and their
  check constraints exist and validate; no user-authored conversation remains
  unactivated; and no current plugin registry entry lacks its matching version.
  Migration-runner tests pass 14/14 and the Neon migration guard passes 20/20.
- Final production-shaped rehearsal at `2026-09-19T11:31Z` on disposable Neon
  branch `br-odd-math-apyqunik`: initial state 248 applied / 25 pending / zero
  drift; all migrations 0249 through 0273 applied; final verification reported
  273 applied / zero pending / zero drift. The slowest migration was 0268 at
  342 ms on the observed production-sized data. The branch was deleted after
  verification.
- The first 0249–0273 rehearsal exposed one inherited conversation whose first
  user-message timestamp predated its conversation timestamp. That made the
  original 0268 backfill violate its own `activated_at >= created_at`
  invariant even though the migration command succeeded. Because 0268 is not
  applied in production, it was repaired in place to clamp the activation time
  to the conversation creation time, then the complete rehearsal was repeated
  from a fresh production clone.
- Final invariant evidence: zero conversations with user messages remained
  unactivated; zero activation timestamps preceded conversation creation; the
  cleanup partial index exists; zero plugin entries lack their current version;
  all three permission-based admin policies are present; the automation audit
  table has its unique receipt index, forced RLS, one policy, and zero null
  client IDs; the audit-secret ciphertext column exists and remains nullable;
  all four feature-governance columns and four validated checks exist; inactive
  memberships receive zero permissions; both authorization functions carry the
  active-membership predicate; and the e-discovery append-only trigger is
  enabled. A separate transactional proof on the prior disposable clone showed
  direct e-discovery deletion is refused while deletion caused by a parent
  organization cascade succeeds and removes the child row.

## Rollback

The repository-owned web rollback path is the protected manual dispatch in
`.github/workflows/deploy-production.yml`; it resolves and records the previous
healthy Vercel deployment. Database changes are not reverted by Vercel rollback,
so migration compatibility and any forward-repair procedure must be established
before promotion.

## Blockers and required owner action

- The release is not ready for production QA.
- Production object backup needs a separate-region S3-compatible target and an
  independent credential scoped to it. The currently authorized Cloudflare
  session can administer the existing R2 account but does not supply a separate
  failure domain or an independent backup credential. Application promotion
  remains paused until this prerequisite is met. The separately authorized
  database migration completed with database recovery safeguards recorded above.
- Authentication handoff will be requested only if the final production smoke
  reaches a sign-in boundary.

## CI and security repair checkpoint (2026-09-20)

The repair baseline is `94fada312a53fea70519418547494c52d687c7d0` on remote
`main`. Security repairs were pushed as `103b52950` and `43787483b`; remote
verification is running. GitHub now reports zero open Dependabot alerts.
This checkpoint does not assert a green deployment or change the historical
launch decision.

- Replaced ambiguous regular expressions in plugin version validation, tool
  output parsing, MCP names, environment origins and repository source guards.
  Plugin routes now use the canonical semantic-version validator.
- Crash uploads use an HTTPS-only client with redirects disabled. The targeted
  transport test verifies that an HTTP destination fails before a connection.
  CLI diagnostics no longer interpolate session paths or assertion fixture IDs.
- Repaired JSON import attributes for Node test discovery, semantic warning
  colour usage, and platform-specific Rust lint failures. Windows UI Automation
  retains its existing mutex; an unshared inner Arc was unnecessary.
- Historical audit evidence remains local. Maintained documents identify it as
  local evidence, with paths and fingerprints in the existing coverage record,
  rather than presenting unavailable files as checked-in references.
- Dependency upgrades remove devalue, image-size, extract-zip and stream-json
  advisories. The previous four audit exclusions were removed. Scoped overrides
  use image-size 2.0.4 and Puppeteer browsers 3.2.2; Jayson 5 removes its old
  parser dependency. Stream-json 3.7.0 requires small pnpm patches to Detox and
  Bunyamin's Node stream entrypoints. The repository runs Node 24.
- The auth browser fixture is signed out and cannot create sessions or authorize
  requests. It supplies explicit provider outcomes so accessibility and keyboard
  tests do not depend on a live identity account. Tests select the exact submit
  button, scope alerts to the form, and enter the password step before testing
  its reveal control. Keyboard coverage checks every visible enabled control.
  Cookie-banner tests wait for the actual banner. The enterprise sweep defaults
  to the build under test; production remains available through its explicit URL.

Verified locally: dependency audit reports zero vulnerabilities at every severity
with no advisory exclusions; web typecheck passes; 24 auth and cookie-scroll
browser cases pass; the desktop suite passed 55 cases with one stale greeting
assertion and one pre-existing skipped case, and the corrected greeting case
passes independently. Focused security coverage passes: 36 contract cases,
25 skill cases, 8 concept-guard cases, 17 plugin cases, 41 hash-boundary cases,
16 crash-report cases, 120 CLI session cases, 32 environment-isolation cases,
42 additional plugin/export/prompt-injection cases, 19 auth component cases,
and 27 quota-authorization cases. These groups overlap and are not a unique total.
Upgraded consumers also passed JSONL parsing and malformed-input handling,
trace-file merge, browser-tooling module loading, PowerPoint image export and a
mock-transport Solana RPC. No paid model calls were used for these checks.

GitHub alerts 794, 795, 800, 806 and 807 were classified as false positives with
an evidence comment on each alert, rather than changing the digest algorithms:

- 794 hashes a retrieval idempotency key derived from user ID and retrieval kinds.
- 795 indexes an API key generated with 32 random bytes, not a human password.
- 800 hashes identity into a deterministic rollout bucket, not password storage.
- 806 binds promotional-quota evidence to a provider-issued credential fingerprint.
- 807 hashes ordered export metadata into a chain-of-custody integrity digest.

The authentication helpers implicated by taint propagation return verified actor
identifiers and scopes, not the bearer secrets. Functional and source review are
recorded above; a fresh CodeQL run is still required for the repaired findings.
The initial independent investigation completed; the subsequent independent
review worker hit a usage limit before returning a review. The coordinator
therefore performed the separate parser, transport and consumer review locally.

The six local enterprise accessibility checks and the desktop/CLI library
Clippy command also pass.

The previous full JavaScript CI run completed with 2,165 passing web test files,
nine failing files and four skipped files. The follow-up repairs complete UI
partial mocks, assert the new Free-first keyboard order, refresh measured RLS
claims and give the repository-wide raw-error subprocess a 30-second deadline
inside a 35-second test budget (measured locally at 1.32 seconds). No scan scope
or assertion was removed. The local-only quota endpoint now admits browser
sessions, not developer API keys; Jev selected this boundary at 0.89 confidence
(input fingerprint `a93554710e99fab107276e0a0c4c1998abe719ef17436d7aadded630f601b7c4`).
The 11 targeted files, including the real RLS authentication adapter and quota
route, pass all 84 tests. API-key rejection and session binding remain covered.

Next: push this JavaScript follow-up with hooks enabled, then inspect CI,
CodeQL and dependency alerts for the resulting commit. Passing local checks
must not be described as a verified green remote pipeline. The independent
production-backup prerequisite above remains unresolved.

### Subsequent CI findings and unsuppressed dependency audit

Remote `b8ebbb886` contains the 84-test web follow-up. The next run exposed
React 19 type identity drift and VS Code's legacy CommonJS TypeScript handling
of shared JSON import attributes. Workspace React types are now aligned at
19.3.0. VS Code typechecking uses bundler resolution; integration test bundles
use the existing esbuild pipeline and retain strict typechecking. The public
DOMPurify Config type replaces its CommonJS-only namespace reference, with no
sanitizer-policy change. All 62 workspace typecheck tasks pass; the forced VS
Code project-reference build passes; all 221 webview tests and all nine packaged
VSIX/real CLI integration tests pass. A mismatched local VS Code cache contained
1.137.0 under a 1.131.0 directory; it was preserved outside the cache and the
actual pinned version was downloaded before the successful run.

The Typesafe skill integrity failure came from Markdown table formatting after
its original hash was recorded. The pinned upstream skill, formatted with the
repository's Prettier, is byte-identical to the checked-in skill. Regeneration
changed only that skill's hash; integrity verification now passes.

An independent Rust audit run outside the repository (ignore list empty)
identified one previously suppressed vulnerability: RUSTSEC-2026-0258 in h2
0.3.27. The all-target/all-feature dependency graph identified oauth2's bundled
reqwest 0.11 as the sole remaining source. The adapter now uses the existing
reqwest 0.13 transport through the host egress owner, retaining configured
local/private OAuth endpoints, certificate verification, request/response data
and disabled redirects. All four code/refresh exchange sites use it. Cargo
removed the obsolete HTTP stack; the vulnerability suppression and its policy
registration were deleted. Both unsuppressed Rust and JavaScript dependency
audits now report zero vulnerability-class findings. Rust still reports
maintenance, unsoundness (glib) and yanked-crate warnings; this is not a claim
that those warnings or all security risks are gone.

The independent transport review found no new bypass or regression, and
identified an existing unbounded body read. The final adapter reuses the shared
MCP OAuth bounded reader for that response. The initial 72 OAuth cases, 19
egress cases, Rust library Clippy and dependency bans/licenses/sources checks
passed. The four final transport regressions pass, including rejection above
the canonical OAuth response-size ceiling; the final Rust lint rerun passes.
The security-policy regression now requires zero cargo-deny advisory exceptions.

Jev selected the shared transport at 0.98 confidence (fingerprint
`f17c00a5402d49cd29c5bcfa2fb9b83ff61c9b83d2fc33484c984aaa35837727`),
and bundler-based VS Code compilation / React type alignment at 0.99 / 1.00
(fingerprint `62b793fb7f3d804f653d10d576a573fde4b50521c6a53ec58f1f2a8f80d1ffd8`).
Remote CI and CodeQL still require verification after this batch is pushed.

### Public-page CI fixture follow-up

Commit `6c382b80d` is on main. GitHub reports zero open Dependabot alerts;
the JavaScript CodeQL analysis closed the repaired findings, leaving five
Rust alerts awaiting a fresh Rust analysis. These are pending verification,
not dismissed findings.

The preceding web CI run exposed 22 enterprise page failures from requests to
the deliberately non-routable `clerk-ci.invalid` provider. A local reproduction
with the same placeholder key failed at the same request assertion. The suite
now reuses the existing signed-out provider fixture only for loopback targets;
explicit remote targets still use the real provider. The fixture intercepts
both Clerk browser bundles. Page, console and request assertions remain intact.
Jev selected this approach at 0.99 confidence (fingerprint
`8cba2d68398d239d982f5bf9ef8d590a1159b4d2c2f506985b0ef5863f36f9dc`).

The development-server rerun encountered HMR WebSocket errors and auth
readiness failures, so it was stopped and replaced with the production build
used by CI. That build, including TypeScript, passes. All 37 enterprise and auth
accessibility cases pass against it with two workers and zero retries. The
previously flaky signup field-error case also passes five isolated repetitions
without retries. The remaining fixture consumers pass 14 cases with one existing
conditional skip. Targeted ESLint, Prettier and diff whitespace checks pass.
Evidence: `/tmp/agi-enterprise-repro.log`,
`/tmp/agi-fixture-production-build.log`,
`/tmp/agi-enterprise-production-fixed.log`,
`/tmp/agi-auth-readiness-stability.log`, `/tmp/agi-auth-fixture-consumers.log`.

The subsequent Rust analysis at `43787483` closed four of the five alerts.
Residual alert #793 still classified `parsed.username()` in the crash envelope
URL as cleartext transmission. Independent review confirmed the only upload
path rejects non-HTTPS DSNs, builds an HTTPS URL, and uses a client with
`https_only(true)` and redirects disabled. The installed reqwest 0.13.5
implementation rejects HTTP before connecting, including when proxies are
configured. All 16 focused crash-report tests pass, including rejection before
any connection reaches the local listener and expected valid envelope content
(`/tmp/agi-crash-alert-verification.log`). No live HTTPS delivery was exercised.
Jev selected evidence-backed false-positive disposition at 0.99 confidence
(`b0b87516c032151c2918b3a28a4cb376940808ebd3b3556b9d67d17e944d1ad9`).
Alert #793 was dismissed with this evidence; no scanner rule was disabled.
At that checkpoint, GitHub reported zero open code-scanning alerts and zero open
Dependabot alerts; the subsequent analysis is recorded below.

Next: preserve the running native CI checks, push the fixture correction, and
verify fresh CI results. The most recent remote Rust security, repository
operability, skill-integrity, cross-version and standalone desktop E2E workflows
pass. The main CI build remains in progress.
The separate-region production object-backup prerequisite remains unresolved.

The follow-up cloud inspection confirms the primary private bucket is in WNAM.
Cloudflare documents an EU jurisdiction endpoint as a supported separate
location, but the current Wrangler OAuth session receives HTTP 403 / code 9109
from token administration (`GET /user/tokens`). No scoped backup credential was
available and no production configuration was changed. The existing Neon
project is in `aws-us-east-1`, outside the `us-east-2` availability stated by the
installed Neon Object Storage guidance. Cloudflare references:
[data locations](https://developers.cloudflare.com/r2/reference/data-location/)
and [scoped R2 credentials](https://developers.cloudflare.com/r2/api/tokens/).

The Rust analysis of `6c382b80d` raised #808 at the shared OAuth adapter.
All three reported sources are `#[cfg(test)]` loopback fixtures using dummy
credentials. The live fixed-provider manager selects HTTPS token endpoints;
the configurable desktop MCP OAuth manager has no live callers in the repository.
The separate shared MCP OAuth implementation validates remote HTTPS endpoints.
Independent review confirmed this reachability distinction. The shared adapter
itself accepts HTTP, so this disposition does not claim it enforces TLS for
arbitrary future callers.

Jev selected verification and false-positive disposition at 1.0 confidence
(`be0e47fe001407bca05fd4cac1704d88e812bfc530b7933945da171ef6a6f4ad`).
After building the isolated checkout's missing native-host prerequisite, all four
focused OAuth transport tests pass: code/refresh protocol preservation, error
status/body/repeated headers, capped response bodies, and refusal to forward
credentials on redirects. The investigator also passed all three canonical MCP
HTTPS-enforcement tests. Evidence: `/tmp/agi-native-host-build.log` and
`/tmp/agi-oauth-alert-verification.log`. Alert #808 was dismissed as a test-only
false positive with this evidence; no scanner configuration changed. GitHub
again reports zero open code-scanning and Dependabot alerts.

Remote CI on `6c382b80d` reports Windows success (later found to mask test
failures; see correction below) and passes macOS Rust checks, Linux default
Rust tests/Clippy, all-feature Clippy, iOS build/onboarding, desktop/Chrome E2E,
VS Code with the real CLI, security scans, contracts, DB/RLS and repository
guards. The complete affected JavaScript test step passed in 41m23s, followed
by webview and CLI wrapper tests. The final Next build compiled successfully
but its TypeScript subprocess exhausted the default 4 GB heap. The build step
now receives the same 8 GB `NODE_OPTIONS` setting as the passing standalone
typecheck; Turbo already explicitly passes this variable through. The local
production build had passed with that setting earlier in this batch. Workflow
YAML, environment propagation and formatting checks pass. Jev selected this
step-scoped correction at 1.0 confidence
(`f5e3e8e7469d600517a5ab0041f536e97cc2523f745dee3c201fad5e5664d6f3`).
Remote rerun remains required for this correction and the browser fixture.
Evidence: `/tmp/agi-js-6c-job.log`.

A fresh cargo audit from `/tmp`, outside repository suppression configuration,
reports zero vulnerability-class findings with `settings.ignore: []`, plus 17
unmaintained, one unsound and two yanked warnings. Its complete output is
`/tmp/agi-rust-current-unsuppressed-audit.json`.

## Windows CI suppression correction, 2026-09-20

The Windows job on `99fd8a995` reported success while `cargo test --workspace
--lib` exited 1: 2,647 CLI cases passed, 34 failed, one was ignored and one
filtered. Its existing `continue-on-error: true` masked those failures and
prevented subsequent desktop tests from being reached. Earlier Windows success
statements describe GitHub's job conclusion, not a passing test suite. Evidence:
`/tmp/agi-windows-99fd.log`, CI run `35499143996`, job `106047808375`.

The correction removes that suppression and its canonical security-gate
exclusion, so the existing policy guard rejects an unregistered reintroduction. Native Windows command paths now retain backslashes; glob rejects
rooted and drive-prefixed patterns while retaining canonical result containment.
Remote MCP transports no longer require an irrelevant local subprocess sandbox;
stdio still fails closed when its backend is unavailable. Regression cases cover
Windows drive-relative, rooted, UNC and verbatim paths, a legitimate in-project
glob, Windows command paths, remote MCP and unavailable stdio sandboxes.

Fixtures use JSON serialization for rewritten hook paths, explicit repository
line endings, native absolute paths and source locations. Seatbelt-only tests
remain active on Unix, where that path grammar applies; platform-neutral sandbox
checks and unsupported-backend rejection remain active on Windows. No production
sandbox restrictions were relaxed. Two locally exposed worktree test races now
use the existing child-process test mutex and private temporary worktree paths.

Jev selected repair-and-enforce at confidence 1.0, request hash
`f90d8ab2c69dea5c16f867a3a4bcaa9502683c6a41d7a196e369b59c59558b4e`.
An independent read-only boundary investigator traced glob and MCP. The requested
fresh candidate reviewer could not start because the agent thread limit was
reached, so the coordinator performed a separate bypass and compatibility review,
including native path components, remote/stdio branches and direct callers.

The initial concurrent local CLI suite passed 2,720 cases and exposed two worktree
fixture races. A serial run passed 2,723 cases with one existing ignored case;
normal-concurrency verification after the race correction is recorded below.
Windows-specific regression execution remains a remote-runner requirement.

The complete CodeQL analysis for `99fd8a995` passed in every language and both
GitHub code-scanning and Dependabot APIs report zero open alerts. Web E2E completed
66 cases on their first attempt and three on retry: two auth hydration timing
cases and one pricing contrast case. This is a passing job with retained flaky
results, not 69 clean first-attempt passes. The final JavaScript build and Linux
Rust lane were still running at this checkpoint. Production backup/approval
prerequisites remain separate and unresolved.

Normal-concurrency revalidation after the worktree fixture correction passed:
**2,723 CLI tests, zero failures, one existing ignored test** in 9.73 seconds.
Logs: `/tmp/agi-windows-portability-final.log` and the earlier diagnostic
`/tmp/agi-windows-portability-serial.log`.

CLI Clippy passed with `-D warnings -D unsafe-code`. Rust formatting and diff
checks passed. The security-gate policy continues to allow its separate,
explicitly registered maintenance advisory and local lock-drift exclusions.

### Remote verification checkpoint after `f9777a111`

The normal pre-commit and clean-worktree pre-push checks passed, and remote main
advanced to `f9777a111`. CI run `35501315844` now enforces Windows test failures;
its Windows job is `106053497365`. `/tmp/agi-windows-strict-ci-watch.log` records
progress. No Windows runtime success is claimed until the actual test output is
available. The coordinator worktree is
`/Users/siddhartha/.codex/worktrees/ci-security-continuation/agiworkforce`.

The previous run `35499143996` completed, including its repaired Next production
build: 383 static pages, successful TypeScript, 41 successful build tasks, and
22,894 passing web tests across 2,174 files. Raw evidence:
`/tmp/agi-js-99fd-final.log`. The new commit changes no JavaScript application
package, so its affected-package lint/typecheck/test/build steps select zero
tasks; its separate webview suite passes 221 cases. Do not describe that short
job as a fresh full web build. Its raw log is `/tmp/agi-js-f977-final.log`.

The obsolete production workflow `35501303092` targeted `99fd8a995` and waited
for `production-web` approval before any deploy started. It was canceled so the
known masked-Windows result cannot promote or block the corrected release queue.
Jev selected that action at confidence 0.98, request hash
`b102fb4f6bb992cd5407723ca11b94e6cd03092c5394e460f761f412836e52a2`.
No approval requirement or production configuration was changed. The separate
signaling workflow `35501303198` passed its service tests and is building its
container. Production backup credentials and the required approval remain gates.

Next action: inspect raw Windows test results for run `35501315844`, repair any
remaining native failures rather than suppressing them, then recheck final CI,
CodeQL `35501315321`, Rust Security `35501315847`, and open security alerts.

### Signaling cleanup package identity

Signaling run `35501303198` passed tests and its container build, but its advisory
cleanup job `106054256531` failed with `get versions API failed. Package not
found.` The build publishes `${github.repository}/signaling-server`; cleanup
incorrectly requested only `signaling-server`. Cleanup now derives the owner and
complete package name from the canonical `IMAGE_NAME`, preserving its existing
five-untagged-version retention setting and permissions. The action documents
owner and package name as separate inputs:
[delete-package-versions](https://github.com/actions/delete-package-versions#usage).
Jev selected this scoped repair at confidence 0.99, request hash
`4c39ca4c502d28d32263fd3c9209287a344a85aea38a11bedff48465760290e2`.
Evidence: `/tmp/agi-signaling-cleanup-failure.log`. CLI package enumeration is
unavailable because its credential lacks `read:packages`; the workflow uses its
own package-enabled token. Actual cleanup success remains a remote requirement.
Railway and Fly deployments were skipped; no production service URL is configured.

### Follow-up: auth readiness and animation-aware accessibility checks

Run `35501315844` fails the login field-error accessibility case on both attempts:
Continue remains disabled after provider loading. Pricing also reports transient
contrast failures on its first attempt and passes its retry. These results
supersede the earlier observation that the signed-out suite was stable.

A browser reproduction using the captured CI login document and corresponding
locally built client chunks isolates a missed readiness event. With the existing
signed-out provider fixture completing immediately, its status is `ready` before
the installed Clerk React adapter registers its effect listener. The provider is
loaded but the product's render-only `clerk.loaded` read remains stale. With the
original 100 ms fixture delay, the same instrument passes. The replay maps two
chunk URLs through the local build's client reference manifest; it is a controlled
client reproduction, not a fresh end-to-end server run.

`identityAuthAdapter.tsx` now subscribes to the provider's status and reads its
loaded snapshot with `useSyncExternalStore`. Its server snapshot stays false;
loading still disables sign-in, and unmount removes the listener. Two regression
cases fail before this repair and pass afterward. All 89 auth tests across ten
files pass, targeted ESLint passes, and the production build including TypeScript
passes. Chromium replay passes six cases alternating immediate and delayed
readiness, plus both timing cases through the password step. The committed
browser regression uses an immediate-load option in the existing fixture.

The enterprise accessibility helper now waits for Reveal initialization and
finite document animations to finish before running the unchanged axe assertions.
A Chromium instrument using the actual reveal CSS verifies final opacity, ignores
infinite decoration, accepts readable text, and still rejects a permanent contrast
defect. This validates the measurement guard; the pricing page still needs its
next full remote E2E result. Jev selected the readiness subscription at confidence
0.98 and the animation wait at 0.44 (request
`12b60d33100e370ddeeb03744469d8c5c98b99e5ea23b87661bc10e8180332f0`).

Three isolated local production-server attempts stalled before rendering login;
the user's localhost:3100 server was untouched. The isolated server was stopped,
and no product server authentication changes were made to bypass that problem.
Remote verification remains required before marking this web lane green.
Evidence: `/tmp/agi-auth-zero-delay.log`,
`/tmp/agi-auth-readiness-regression-before.log`,
`/tmp/agi-auth-readiness-regression-after.log`,
`/tmp/agi-auth-readiness-suite.log`, `/tmp/agi-auth-readiness-build.log`,
`/tmp/agi-auth-readiness-browser-after.log`,
`/tmp/agi-auth-readiness-browser-flow.log`, `/tmp/agi-animation-settle-test.log`.

### Strict Windows follow-up: native shell argument preservation

The strict Windows job `106053497365` now reports 2,663 CLI tests passed,
two failed, one existing ignored and one filtered. This is an improvement over
the earlier 34 failures, not a green Windows result. Desktop tests have still
not been reached. The two remaining failures are the live hook transformer
and the project-agent directory display. Raw log: `/tmp/agi-windows-f977.log`.

The hook failure is production command corruption. Rust's default Windows
argument serialization follows CRT rules, while Git for Windows' MSYS `sh`
consumes paired backslashes inside a quoted argument. JSON-bearing scripts
therefore lose the escapes in native paths before execution. The shared
`process_tree::shell_command` now encodes only the Windows `sh -c` payload with
MSYS quoting, preserving Unix invocation and ordinary executable argv. Hooks,
compound shell tools and the explicit unsandboxed shell branch use this owner.
No permission or sandbox decision changes. The directory renderer now joins
`.agiworkforce` and `agents` as separate native path components.

The independent read-only Windows investigator confirmed the hook path and
identified the other two shell callers. The parser contract was checked against
[MSYS2 runtime source](https://github.com/msys2/msys2-runtime/blob/msys2-3.6.10/winsup/cygwin/dcrt0.cc)
and [Rust's Windows command extension](https://doc.rust-lang.org/std/os/windows/process/trait.CommandExt.html).
The argument encoder targets MSYS/Cygwin `sh`; native Windows verification is
still required. Jev selected this repair at confidence 0.89 and the native display
join at 0.96, request
`bf92ef37a589f7c6e4c73d73c289065e4c1ae9d4bc01daaa9c3398afebfcc53a`.

New shell round-trip tests cover drive/UNC/verbatim paths, trailing backslashes,
quotes, Unicode, control escapes, shell-looking text and JSON stdin. All 2,725
CLI tests pass locally with normal concurrency and one existing ignored test;
this does not substitute for Windows execution. Evidence:
`/tmp/agi-windows-shell-cli-tests.log`, `/tmp/agi-windows-tui-followup.log`.
The completed CodeQL run `35501315321` is successful; a subsequent API read still
shows zero open code-scanning and zero open Dependabot alerts.
CLI Clippy also passes with `-D warnings -D unsafe-code`, and formatting/diff
checks pass. The parent separately reviewed the three changed callers and both
structured-program branches: only explicit shell scripts use the Windows
encoder; authorization, native program argv, process ownership, timeout and
cancellation semantics remain with their existing owners. A fresh reviewer
agent remains unavailable due to the previously reached agent thread limit;
this is not represented as a fresh independent postpatch review.

### Coverage gate integrity follow-up

The historical green Priority Level 1 run `35499143990` concealed a failed
coverage command: 230 files and 462 tests failed, with 2,726 files and 32,410
tests passing. `pnpm test:coverage || true` swallowed the exit status. Root
Vitest 4 also ran package-owned Vitest 5 assertions and resolved package-relative
paths from the repository root. A focused two-file reproduction fails from the
root and passes all 14 cases with the web package's own runner and cwd. The
repository line-floor argument used the invalid singular `threshold` spelling.

Jev selected package-owned runners and a merged Istanbul report at confidence
1.0, request `91be5a40af7d25863e00b37f3f08572ea29cec83f3dada0a4d01d905e6e0b102`.
The repair reuses the existing 23-project list and floor parser, preserves
package thresholds, and enforces the existing 75% aggregate floor. Missing,
empty, malformed or stale reports cannot produce a pass. Eighteen harness and
floor tests pass, including separate package processes and duplicate-source
coverage merging. The full package-owned coverage run is still in progress;
its aggregate is not yet verified. ESLint ignores these scripts under the
existing configuration; Node syntax checks and execution tests provide actual
validation instead of claiming a lint pass over ignored files.

The workflow now propagates coverage failures and retains exact report
artifacts. Codecov auto-search is disabled because the earlier failed upload
selected source files with coverage in their names after no report was generated.
The previous advisory Codecov upload returned HTTP 400 requiring a token, and
the repository has no Codecov token secret. The isolated OIDC follow-up below
addresses authentication; external delivery is not yet verified. Dependency audit after adding the existing
Istanbul coverage library reports zero vulnerabilities at every severity.
Evidence: `/tmp/agi-priority-99fd-clean.log`,
`/tmp/agi-root-coverage-repro.log`, `/tmp/agi-package-coverage-repro.log`,
`/tmp/agi-coverage-floor-check.log`, `/tmp/agi-package-coverage-full.log`,
`/tmp/agi-coverage-dependency-audit.json`.

### Verified web and macOS results on `9c24ac9c5`

Web job `106059036252` passed: 70 browser cases, zero failures or flaky cases,
and nine skipped cases on the development-only preview route. Both the immediate
provider-readiness regression and password-field accessibility case passed on
first execution. Pricing axe accessibility also passed without retry. The public
contrast instrument measured all 240 route/theme pairs with zero skipped pairs.
The complete macOS compile and Clippy job `106059036311` passed, as did extended
feature Clippy `106059036283`. Windows and Linux native execution, JavaScript
checks, and final CodeQL analyses remain in progress at this checkpoint.
Evidence: `/tmp/agi-web-e2e-9c24-clean.log`, CI run `35503385094`.

Coverage harness commit `db2a04e7d` is local and awaiting completion of the
current native CI run before push, to preserve its verification. The full
operability chain and normal commit hooks passed. Full coverage measurement
remains in progress; no aggregate pass is claimed.

### Signup fixture and coverage publication follow-up

The full package-owned web coverage run measured 83.5% lines: 22,893 tests
passed, three failed, six were skipped. All three failures were in the signup
agreement fixture, whose Clerk mock exposed only `loaded` and omitted the
status subscription used by the verified readiness fix. The fixture now exposes
a stable Clerk instance with `on`/`off` and immediate notification; all original
consent, SSO and local persistence assertions remain. The failed file plus the
auth adapter suite pass all 27 cases with coverage. Jev selected this repair at
confidence 1.0, request
`65a528306ff2fe9ae83a83dcfba7c1a349ed4453a0db403a678128aebf6bf31f`.
The original full run is retained as failed evidence; the targeted result is
not represented as a second full-suite pass.

[Codecov's official action contract](https://github.com/codecov/codecov-action#using-oidc)
supports GitHub OIDC without an upload secret. A separate main-push upload job
now downloads the exact coverage artifact and publishes using OIDC, with upload
failure blocking. Only this job receives `id-token: write`; it installs no
project dependencies and runs no project code. Pull-request tests and coverage
remain blocking and retain their artifacts, without granting their test process
an identity token. Source checkout credentials are not persisted. Jev selected
this approach at confidence 1.0, request
`2f1f6c13f69211bd037340d419b9de8dce708a87f14de419ff285974c2676c9b`.
Nineteen harness, floor and workflow isolation checks pass, as do signup-file
ESLint, the pinned-action guard, and frozen lockfile validation. The next main
run must verify actual Codecov account acceptance; configuration alone is not
a successful upload. Evidence: `/tmp/agi-signup-readiness-followup.log`,
`/tmp/agi-coverage-floor-check.log`, `/tmp/agi-coverage-frozen-lock.log`.

### Complete coverage measurement and package-floor repairs

The 23-project local run finished with 33,710 tests passed, three failed and
35 skipped. All three test failures are the signup fixture cases fixed above.
The merged report measures 116,969 of 146,585 lines, **79.79%**, exceeding the
unchanged 75% repository floor. The runner correctly returned failure, including
two additional package-floor failures even though all their tests passed:
routing 94.68% versus 95%, and sync 90.64% versus 92%.

Existing test suites now cover rejected release/evaluation provenance, exact
prompt-version lookup, restrictive memory retention across newer-device merges,
and changed consent categories with unchanged list length. No production path,
threshold or skip changed. Full affected-package coverage passes: routing
**908 tests, 95.17% lines** and sync **138 tests, 92.39% lines**. The next remote
full run remains authoritative for the final combined state. Jev selected these
boundary tests at confidence 1.0, request
`ccd60d0fe9fce8df115bc4b6173d0220f5762bf04eba2b1b590dff8642cafdd2`.
Evidence: `/tmp/agi-package-coverage-full.log`,
`/tmp/agi-routing-coverage-followup.log`, `/tmp/agi-sync-coverage-followup.log`.

### Windows desktop loader repair and completed security scan

Run `35503385094` now confirms all 2,667 Windows CLI tests pass (one existing
ignored case, one filtered case). The desktop library test executable aborts
before enumeration with `0xc0000139 / STATUS_ENTRYPOINT_NOT_FOUND`. No test
has been skipped to bypass that failure. The locked Tauri build chain emits
its manifest as `rustc-link-arg-bins`, omitting the library test executable,
while Tao/Muda import Common Controls v6 procedures. This matches the
[upstream Tauri report](https://github.com/tauri-apps/tauri/issues/13419);
the exact missing procedure was not exposed by the runner.

The desktop now owns one Windows manifest, preserving Tauri's default Common
Controls dependency. Tauri continues to own icon/version resources, with only
its manifest emission disabled. The already-locked `embed-resource` crate
compiles the separate manifest for every desktop artifact, including library
tests, with missing-resource failures enforced. The branch checks the target
OS, preserving non-Windows builds. Native CI now extracts and validates the
embedded manifest from both the ordinary application and the actual Cargo
library-test artifact before running the unchanged workspace tests. Jev selected
this repair at confidence 1.0, request
`66c0d477e07a2ca200620f52b033a06c6eacc6e26b0aa318ab5196d19f8b9bc3`.
Native execution of this repair remains pending the next push.

The completed CodeQL run `35503385040` passed all four language analyses and
its security audit. Fresh GitHub API queries report zero open code-scanning
alerts and zero open Dependabot alerts. iOS end-to-end job `106059036332`
also passed. JavaScript job `106058988001` failed only the three signup mock
cases already repaired and verified above (22,893 passing web tests).
Evidence: `/tmp/agi-windows-9c24-clean.log`, `/tmp/agi-js-9c24.log`.

Independent candidate review found no concrete regression. It retained the
native execution gap: resource presence alone cannot prove the loader error is
fixed, and debug binary inspection does not establish release startup. Rust
formatting, manifest/workflow/document formatting and 26 CI selection/deployment
contract tests pass. Evidence: `/tmp/agi-windows-workflow-tests.log` and
`/tmp/agi-windows-manifest-format.log`.

The full local macOS desktop library check also passes (`cargo check -p
agiworkforce-desktop --lib --offline`), including the changed build script.
The Cargo-generated lockfile adds only the direct edge to the already-locked
resource compiler. Evidence: `/tmp/agi-windows-manifest-check.log`.

### Push and coverage cancellation follow-up

All four follow-up commits reached main at `d6def28a39b1e6a62e5f4fbc6e99a8a0f815390d`
through the complete clean-checkout pre-push guard chain. New CI is `35505437427`,
CodeQL `35505436633`, and package coverage `35505437305`.

The obsolete root-runner coverage run `35503385112` resisted automatic and
explicit normal cancellation, keeping the new coverage run pending. GitHub's
[documented force-cancel endpoint](https://docs.github.com/en/rest/actions/workflow-runs#force-cancel-a-workflow-run)
accepted cancellation (HTTP 202) of that obsolete run only. Its long coverage
step used `always()`, which can continue through cancellation. The follow-up
uses `!cancelled()` so prior failures still collect coverage while explicit or
concurrency cancellation stops expensive test work. Nineteen coverage/harness
checks pass; evidence `/tmp/agi-coverage-cancellation-tests.log`. This follow-up
is retained locally until current native CI evidence completes, avoiding another
immediate full-run restart. Jev selected this bounded approach at confidence 1.0,
request `76bdd0ce05b981465eb86df133831172d9cbc142b67fbf6a16ce95fde5d451c6`.

The previous Linux native job completed tests, trust boundaries and sync parity
before the new push canceled its remaining Clippy step; it is not recorded as a
full job pass. Evidence: `/tmp/agi-linux-9c24.log`.

The obsolete run reached `cancelled` and released the slot; the new package
coverage job `106064730904` is running. The current main database/RLS,
contracts and Chrome E2E jobs have passed.

### Verification on `d6def28a3`

Web E2E job `106064409427` passed all 70 cases with no flaky retries; its nine
skips are the same development-only preview cases. Contrast again measured all
240 route/theme pairs with zero missing pairs. macOS compile/Clippy, extended
feature Clippy, repository guards, dedicated Rust security, standalone desktop
E2E, Chrome E2E, VS Code/CLI E2E, contracts, database/RLS, cross-version and
output-quality jobs passed. Native Windows/Linux execution, iOS, aggregate
coverage and the remaining CodeQL analyses were still running at this checkpoint.
Evidence: `/tmp/agi-web-e2e-d6def.log`, `/tmp/agi-rust-security-d6def.log`,
`/tmp/agi-security-d6def.log`, `/tmp/agi-ci-d6def-watch.log`.

The JavaScript dependency audit reports no known vulnerabilities. Semgrep's
successful gate still reports its 225 raw matches accounted for by the existing
ten reviewed allowlist entries; no allowlist or rule was relaxed. GitHub has
zero open code-scanning and Dependabot alerts, which is distinct from claiming
that every scanner produces zero raw matches. Existing Rust advisory exceptions
are likewise not represented as absent; unsuppressed vulnerability-class results
and the dependency-policy gate remain the relevant evidence.

The pending cancellation-only follow-up is `31e0c200c`. Its deterministic scope
selector reports all expensive surface lanes false; Turbo's affected dry run
selects no package tasks. This establishes unchanged native/application scope,
not a substitute for the follow-up workflow/coverage verification.
Evidence: `/tmp/agi-cancellation-affected-graph.json`.

Native cache investigation is recorded once as `CI-NATIVE-CACHE-2026-09-20`.
Jev selected a non-blocking performance follow-up rather than restarting the
current native verification, confidence 0.98, request
`5465eea504845c6e9209302bc0a51b750384247e6952fabf1a9050b792af4063`.
Windows compilation passed and reached the manifest verification step.

### Coverage prerequisite and fixture follow-up

Run `35505437305` measured 79.79% aggregate lines with all existing thresholds
unchanged. The signup and package-floor repairs passed. Web coverage exposed a
missing Chromium executable and a 64 MiB compression fixture timing out at 5 seconds.
The latter reproduces locally under coverage at 5003 ms. Chromium now uses the same
installation command as main CI. The archive fixture shares a valid workbook with
the honest control and uses 256 KiB padding; the test measures actual inflated
member bytes divided by ZIP bytes against the canonical 120x limit. An independent
source/mutation probe measured 215.94x and showed removing the preflight guard
accepts that same workbook. The streaming-member guard test remains unchanged.
Jev selected this approach at 0.99, request
`fb15a740f43f0c3decf5f48f4516d8f2ac66f9236fc90be9a705b484873fcab8`.
All 12 focused browser/archive tests pass under coverage (1.28 seconds), and all
20 coverage-harness/floor tests pass. Independent post-change review found no
blocking regression. These targeted results do not replace full remote coverage.
Evidence: `/tmp/agi-decompression-before.log`, `/tmp/agi-decompression-after.log`,
`/tmp/agi-coverage-prerequisite-tests.log`, `/tmp/agi-coverage-d6def-clean.log`.

The isolated Codecov uploader obtained an OIDC token, but Codecov returned HTTP404
`Repository not found` for the exact repository slug. No Codecov secret exists;
the available GitHub token cannot list user app installations (403). The official
[quick start](https://docs.codecov.com/docs/quick-start) requires a connected GitHub
app and repository setup. The browser reached GitHub sign-in for Codecov and was
left as a handoff. Account activation is not verified, and the upload remains a
blocking failure. Evidence: `/tmp/agi-codecov-d6def.log`.

Linux native tests, trust-boundary/sync checks and final Clippy have now passed on
`d6def28a3`; iOS release simulator build and first-run onboarding also passed.
Windows manifest verification and the main JavaScript job are still running.
Evidence: `/tmp/agi-linux-d6def.log`, run `35505437427`.
The combined follow-up now touches a web test, so the earlier cancellation-only
scope result does not describe this combined diff; web verification is required.

### Windows runtime repair after manifest verification

Run `35505437427` is complete. The Windows manifests passed, followed by 2,667
CLI passes and desktop execution with 5,266 passes, 180 failures and 46 existing
ignores. Other main-CI lanes passed, including Linux/macOS Rust, all-feature
Clippy, full JavaScript tests/builds, iOS, browser E2E/accessibility and security.
CodeQL `35505436633` passed all four languages; fresh GitHub APIs report zero open
code-scanning and Dependabot alerts. Deployment workflows were skipped after CI
failed, which is not deployment verification.

The Windows candidate confines UI Automation and all cached native interfaces to
an MTA worker, using bounded messages carrying ordinary data. Worker shutdown
releases interfaces before COM uninitialization. Shared path comparisons reconcile
ordinary/verbatim Windows paths, case and separators while preserving each
caller's deny policy and using the original canonical path for operations.
Traversal is rejected before filesystem resolution; benign names containing two
dots remain accepted. Platform test fixtures use actual temporary directories and
platform shell/runner contracts. Memory tests stop holding plaintext handles open
during encrypted migration; MCP fixtures receive explicit paths without changing
HOME or the imported-server consent gate.

Jev selected this bounded repair under request
`e094be82aa21d43b790fc78af16b784f48696cee07b7ac4b60d556ba9d1e82bb`.
Windows UIA module and test metadata cross-compilation passes; actual Windows
execution remains pending. Source and failure evidence:
`/tmp/agi-windows-d6def-clean.log`, `/tmp/agi-windows-uia-check.log`.
The Codecov HTTP 404 repository-connection blocker is unchanged; no authentication
or protected production environment review was bypassed.

Independent review reproduced a remaining dangling-symlink route in both write
validators: an allowed alias to an absent protected file was retained and later
followed by the write. Both validators now distinguish an absent path from an
unresolved link and reject resolution errors. The extracted production-method
probe failed its new regression before correction (15 passes, one failure) and
passed all 16 checks afterward, including existing-link and ordinary temporary-file
controls. Evidence: `/tmp/agi-path-boundary-before.log`,
`/tmp/agi-path-boundary-after.log`. Windows UIA library Clippy also passes with
`-D warnings -D unsafe-code` in the isolated cross-target compile harness.
A broader test-target Clippy probe found seven pre-existing UIA fixture lints
(length checks and an unjoined child); it is not the owning CI's library-only
Clippy contract and was not represented as passing. The complete desktop test
binary is being rebuilt for final affected-boundary execution.

Final affected desktop execution: `cargo test -p agiworkforce-desktop --lib
--offline -- <affected filters>` passed 114 tests, zero failures/ignores. Filters
covered both path validators and their legitimate controls, shared blocked paths,
MCP configuration, memory/outcome fixtures, encryption preservation/wrong-key/
corruption tests, platform sandbox/archive/permissions fixtures and rate-limit
contracts. Evidence: `/tmp/agi-windows-focused-tests.log` (complete selected test
names). `cargo fmt --all -- --check`, `git diff --check`, and
`pnpm check:rust-egress-boundary` also passed. These local results do not replace
native Windows runtime verification.

Owning desktop library lint passed: `cargo clippy -p agiworkforce-desktop --lib
--offline -- -D warnings -D unsafe-code` (2m33s), evidence
`/tmp/agi-windows-local-clippy.log`. The staged secret guard passed all 54 harness
checks and scanned 13,352 files with its existing reviewed exemptions unchanged.

Continuation checkpoint: all three pending commits reached main at
`31ecfa8252a607bf35dc7bdffe18066ed8f7a256` through the complete clean-checkout
pre-push chain (`/tmp/agi-windows-runtime-push.log`). The worktree is
`/Users/siddhartha/.codex/worktrees/ci-security-continuation/agiworkforce`.
Native runtime repair CI: `35509236785` (Windows job `106074185871`);
coverage: `35509236745`; CodeQL: `35509236121`; Rust Security: `35509236799`.
These runs are still executing. Next action is to inspect their actual results,
repair only newly evidenced failures, and verify fresh alert counts after CodeQL
finishes. Preserve the 114 local passes and completed prior unchanged-surface
checks; do not replay them without a new relevant change. Codecov browser tab 10
remains at GitHub sign-in, and production review is still owner-controlled.

Linux follow-up on `31ecfa825`: job `106074185782` executed 5,355 passing desktop
tests, one failure and 31 existing ignores. The failure was the Git fixture's
expected error text: `../outside.txt` now fails at the shared traversal guard
before the later repository-containment guard. It reproduced locally. Jev
selected separate boundary cases (confidence 0.77, request
`88962ac9eab90bb7dd8d0cc99133360d64a3a00e2876da4e1c90b679d63183d0`).
The test now asserts the traversal rejection and separately verifies an absolute
outside-repository path and a resolved external symlink still fail containment;
existing allowed relative and absolute paths remain controls. Production code
and security policy are unchanged. All eight focused Git/shared-path cases pass.
Evidence: `/tmp/agi-linux-31ecfa-clean.log`, `/tmp/agi-git-path-before.log`,
`/tmp/agi-git-path-after.log`.

Completed on the pushed commit: main security scans, repository guards, database/
RLS, contracts, JavaScript lint/typecheck/test/build, macOS Rust, all-feature
Clippy, desktop E2E, web E2E/accessibility, Rust Security, Repo Operability,
pinned actions, cross-version and Guardian. CodeQL run `35509236121` passed all
four language analyses and its security audit. Fresh GitHub API queries report
zero open code-scanning alerts and zero open Dependabot alerts. The Rust audit
reports zero vulnerabilities under the existing policy; maintenance and
unsoundness warning-policy debt is unchanged and was not represented as absent.

Windows job `106074185871` compiled the repair and passed manifest verification,
then stopped while compiling the desktop test executable because a Windows-only
Piper test called `contains` on `anyhow::Error`. It did not reach native test
execution. The assertion now renders the error before checking its message. A
focused harness compiles the relevant module and its tests for
`x86_64-pc-windows-msvc`; all seven Piper bundle tests pass locally. Fresh native
Windows execution remains required.

Priority Level 1 run `35509236745` ran every package suite. The web package had
22,895 passes, one timeout and six skips; all other package suites completed, the
aggregate line result was 79.8% against the unchanged 75% floor, and package floors
passed. The timeout constructed eleven 2 MB zip members with DEFLATE even though
the assertion exercises only the declared expanded-size preflight. That one
fixture now uses ZIP STORE, retains the eleven-member 22 MB expansion and unchanged
20 MB production limit, and completes its focused rejection in 0.7 seconds. Jev
selected the fixture-only repair at confidence 0.98, request
`855208cf0b37b707aaa016f53037c7edae63d5c959262bb49d5bc565032f1965`.
The separate upload job still receives a valid GitHub OIDC token and then receives
Codecov HTTP 404 `Repository not found`; repository connection remains an external
blocking prerequisite.
