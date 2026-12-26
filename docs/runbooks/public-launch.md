# Public Free Launch Plan

Status: Current
Owner: Platform lead; the founder for every outward step
Last updated: 2026-12-05

The one plan for making the Free product public on all six surfaces (Web, Desktop, Mobile,
Chrome, CLI, VS Code). It orders the work and points to the owners; it does not copy them. Live
status belongs to the owners named in each row, so re-read them before trusting a cell here.

## Dates and what they mean

| Date                 | Meaning                                                                                                                                                                                                                                   | Source                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 2027-01-01, target   | Internal target for the public Free launch. Not announced: the site's public label is "Release date to be announced".                                                                                                                     | `docs/compliance/compliance-matrix.md:100`; `apps/web/lib/marketing-constants.ts:30`                |
| 2027-01-01, floor    | The earliest day any paid plan may be sold (R-07). Checkout stays closed behind the upgrade waitlist and `STRIPE_CHECKOUT_ENABLED` until the founder opens it. Free launch does not open sales; sales are a separate go-live (section 8). | `docs/decisions/2026-11-28-recorded-founder-instructions.md:40`; `docs/product/commercial.md:14-16` |
| Free is already open | Managed Free is open to every signed-in account with no invitation (D-2026-12-01-01); the web app is deployed.                                                                                                                            | `docs/product/commercial.md:10-13`; `docs/work/engineering-org/README.md:20`                        |

## 1. The gate

A surface joins the launch when a Free account can do, on the publicly obtainable build,
everything `docs/product/commercial.md` "Free On Each Surface" scopes for it, and each line of
`docs/product/requirements.md` section 23.4 that applies has a Free-plan evidence record for that
surface. A local-build record proves the code path only; a line closes on a record from the
released build or production (requirements 23.4, AGENTS.md section 13). Line-by-line levels:
`knowledge-base/70-qa/start-here/free-launch-readiness.md`.

Constraint on closing it: the founder limited Free evidence to local builds on 2026-12-04
(`docs/work/engineering-org/README.md:203`, decision log). Closing any line therefore needs the
founder's go-ahead for a check on the released build or in production (section 9, decision 1).

## 2. Readiness per surface (read 2026-12-05)

No surface has a Free-plan record on its released build or in production
(`free-launch-readiness.md`, Levels, "production").

| Surface | Public artifact today                                                                                                                                                                                        | Free evidence                                                                                                                                                                                                                                                                                                                                                                                                        | What closes it                                                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | Deployed by hand, `62483efb1b`, migrations through 0463 (`docs/work/engineering-org/README.md:20`); the deploy workflow is disabled (`docs/runbooks/release-rollback.md:62`)                                 | Local only: sign-in, a streamed turn, history, projects, upload, limits (S81.02, S17.02, S5.10, S4.08, S14.01, S10.28). Memory, sign-up with email code, the sixth project and the daily counts never run. The Upgrade dialog (S10.30) passes on a local build of 2026-12-05 after two earlier records of that day failed and then partly passed (`audit/ledger/verification-records.jsonl`, last S10.30 web record) | The combined launch branch deployed; readiness "Next checks" 1 on the released build                                                                                                                                                     |
| Desktop | None; never released; site says Coming soon (`apps/web/lib/surface-status.ts:8`)                                                                                                                             | Local unpackaged shell: Free journey passes (S17.02, S5.10, S10.28, S4.39, S86.09); S70.01 and S81.02 partial (`audit/blockers/38-desktop-public-release.md:10-23`)                                                                                                                                                                                                                                                  | Every step of blocker 38: candidate built without publishing, packaged acceptance, Free journey on the installed build, then publish                                                                                                     |
| Mobile  | Not listed. iOS submission was in progress in another session on 2026-12-04; Android refused by Play on 2026-11-26 (`docs/work/engineering-org/wave-01-discovery.md:62-63`); current review state unknown    | iOS simulator only, local server, dev-client build: sign-in, streamed turn, history, limit, sign-out pass (S3.01, S17.02, S5.10, S10.28, S86.09); S4.39 and S81.02 partial. None on a device or store build                                                                                                                                                                                                          | `docs/runbooks/mobile-store-first-release.md` in its order; blocker 36 (no Android screenshots); the age, Clerk template and "[Mobile] First store release" items (iPad decision D2, store-image build, real-iPhone checks) in section 8 |
| Chrome  | Store 0.0.5, uploaded by hand; source 0.0.6 (`audit/blockers/35-chrome-web-store-release-blockers.md:45-51`)                                                                                                 | Local build: sign-in, turn, cross-surface history, sign-out pass (S3.01, S19.10, S18.28, S86.09); S74.03 and S10.28 partial; Store-identity sign-in never seen (EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01)                                                                                                                                                                                                            | Blocker 35 "What is left": the Google identity re-bind (the store warning was decided 2026-12-12, D-2026-12-12-03), a tagged `v-ext-0.0.6`, the release rows on that ZIP                                                                 |
| CLI     | `v-cli-0.0.1` on GitHub Releases, which carries the never-run flaw (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md:5-6`); 0.0.11 is the next version (`apps/cli/Cargo.toml:4`), not published | A local release build of 0.0.11 plus an uncommitted fix: `agi login` and logout (S72.10), Cloud refused before any request (S78.19), own-key turn (S15.28) pass; `agi usage` shows credit meters (S72.18 partial); no Local turn completed (S78.24 partial)                                                                                                                                                          | Tag 0.0.11 from the merged launch branch (`docs/runbooks/cli-release.md`, "Every later release"), `install.sh` smoke on macOS and Linux, then blocker 14 is deleted                                                                      |
| VS Code | Marketplace 0.0.1 Preview, uploaded by hand (`docs/work/engineering-org/wave-01-discovery.md:67`)                                                                                                            | Packaged local 0.0.2 VSIX with a local CLI debug build and local server: sign-in and sign-out pass (S3.01, S86.09); Free Cloud refusal and own-key turn partial (S78.19, S15.28). No Free Local turn seen; nothing on the Marketplace build                                                                                                                                                                          | The fixed CLI released first; then a tagged release (`docs/runbooks/vscode-marketplace-publish.md`, "Each release") and one Free Local turn in a clean profile                                                                           |

Site status on the launch branch says Available now for Web, CLI, VS Code and Chrome
(`apps/web/lib/surface-status.ts:6-13`). The CLI and VS Code labels are ahead of their released
artifacts while the published CLI is 0.0.1 (blocker 14); see section 9.

## 3. Cross-surface gates (read 2026-12-05)

| Gate                           | State and evidence                                                                                                                                                                                                                                                                                                        | Owner                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Outage detection from outside  | Not set up: no Sentry DSN, heartbeat or page monitor; free accounts approved 2026-12-04, keys not handed over                                                                                                                                                                                                             | F12 in `audit/decisions/founder-actions.md`; `docs/runbooks/incident-response.md`, External monitoring; blocker 32 |
| Exposed credentials rotated    | Open, release-blocking for the public launch                                                                                                                                                                                                                                                                              | founder-actions, "[Security] Rotate the credentials printed on 2026-12-04"                                         |
| Deleted-items purge on         | Open, release-blocking (published privacy promise)                                                                                                                                                                                                                                                                        | founder-actions, "[Privacy] Turn on the deleted-items purge"                                                       |
| Public and legal text reviewed | Open, release-blocking (public claims); counsel questions unsent                                                                                                                                                                                                                                                          | founder-actions, "[Legal] Review the public and legal text changed on 2026-11-30"                                  |
| Migrations applied before code | Applied through 0463 on 2026-12-05 (`docs/work/engineering-org/README.md:20`); the founder-actions entry for 0463 is closed and the 0426 to 0453 entry now holds only the test-billing wipe (2026-12-05)                                                                                                                  | `docs/runbooks/release-rollback.md`, "Deploying by hand"                                                           |
| Release pipelines configured   | Partly done: `macos-release`, Windows signing and the VS Code publish identity missing; the environment probe is red                                                                                                                                                                                                      | founder-actions, "[Release] GitHub environments and variables"                                                     |
| Provider accounts funded       | Anthropic account recorded without API credit on 2026-09-12, current state unknown; OpenRouter top-up open; the provider-funded Free quota route was removed in 3ca9aa73f0                                                                                                                                                | founder-actions, "[Providers]" entries and "[QwenCloud]"                                                           |
| Rollback path tested           | The weekly drill fails NOT RUN until `production-web-readonly` exists (CI-ROLLBACK-DRILL-CONFIG-MISSING-01); blocker 33 lists two structural gaps                                                                                                                                                                         | `docs/runbooks/release-rollback.md`, The drill                                                                     |
| Free journeys in CI            | None; every Free record was driven by hand or by an agent                                                                                                                                                                                                                                                                 | `free-launch-readiness.md`, Testing and monitoring                                                                 |
| Free help article              | None yet                                                                                                                                                                                                                                                                                                                  | `docs/runbooks/support-operations.md`; `apps/web/content/support/`                                                 |
| Continuity and breach gaps     | Open and stated: no RPO or RTO, untested point-in-time recovery, no on-call (blocker 34); no operator path to mail affected people, breach runbook not reviewed by counsel (blocker 37); product P0 gaps, whose Managed Free controls gate the paid launch (blocker 30). No record says whether they gate the Free launch | `docs/runbooks/business-continuity.md`; `docs/runbooks/personal-data-breach.md`                                    |
| Database plan                  | Neon Free by founder choice, an accepted risk; it suspended 2026-11-24 to 12-01                                                                                                                                                                                                                                           | `docs/work/engineering-org/README.md:181-183`; blocker 31                                                          |

## 4. Release order

Start order differs from the order surfaces become public: store review has the longest lead
time, so Mobile starts first and runs in parallel.

1. **Pre-flight (founder).** Rotate the exposed credentials; set up monitoring and run the
   founder drill in `incident-response.md`; approve the legal text review; confirm the purge
   switch. Nothing public is announced before these.
2. **Mobile submissions.** Follow `mobile-store-first-release.md` section 3. The phone depends on
   the web deployment listed in its section 4.2.
3. **Web.** Merge the combined launch pull request; build without promoting, apply pending
   migrations, verify, then promote (`release-rollback.md`, "Deploying by hand", R-03). The
   founder orders every production deploy (R-01).
4. **CLI 0.0.11.** Tag after the merge with the founder's confirmation; smoke `install.sh`; record
   the runs; delete blocker 14.
5. **VS Code.** A tagged release after the fixed CLI is the one it installs.
6. **Chrome.** After the Google identity re-bind and the store-warning decision, tag
   `v-ext-0.0.6` and run the blocker 35 rows on that ZIP
   (`docs/runbooks/chrome-web-store-publish.md`, Release).
7. **Desktop.** The installer bundles the CLI from the tagged commit, so it follows step 4;
   follow blocker 38 and `docs/runbooks/desktop-electron-macos-release.md`.
8. **Surface status.** Flip each `SURFACE_STATUS` entry only when its artifact is obtainable and
   its Free record exists; mobile store links follow DEF-3226 (founder-actions, "[Console]").

## 5. Launch-day checklist

- `/api/version` serves the intended commit; `pnpm db:migrate -- status --target production`
  lists nothing pending.
- `node scripts/release/rollback.mjs --dry-run --reason "launch-day check"` names a target and
  a rollback floor (`release-rollback.md`, "The rollback floor"), and the operator knows the kill switches in `apps/web/lib/feature-flags/kill-switches.ts`.
- A test alert reached the founder through each external monitor (founder drill done and dated).
- `contact@` mail reaches a named reader (F12).
- Checkout is still closed: a Free account sees the waitlist, not a payment form (R-07).
- Each surface's site label matches what a person can install today.
- Every surface in the launch has a Free record on its released build (section 1).
- The public label in `apps/web/lib/marketing-constants.ts` changes only on the founder's word.

## 6. Rollback and stop levers

| Surface            | Lever                                                                                                                                                                                                                                                                                                       | Owner                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Web                | Roll back code only, by the laptop path while the deploy workflow is disabled. Production `62483efb1b` (#652) reads 0463 on every metered Free request, so the 0463 down file runs only when the rollback target predates #652 (this rule stays here; the founder action that held it closed on 2026-12-05) | `docs/runbooks/release-rollback.md`                                  |
| All Cloud surfaces | Per-capability kill switch or version disable; `AGI_MANAGED_COMPUTE_PRIVATE_BETA` as the incident switch for managed compute                                                                                                                                                                                | `release-rollback.md`, Mobile table; `docs/product/commercial.md:13` |
| Mobile             | Server levers above, an over-the-air JavaScript update, or a new binary through review                                                                                                                                                                                                                      | `release-rollback.md`, "Mobile: what can be stopped"                 |
| CLI                | Mark the release a prerelease or delete it; publish a fixed version                                                                                                                                                                                                                                         | `docs/runbooks/cli-release.md`, "Pulling a bad release"              |
| Chrome             | Store recovery steps                                                                                                                                                                                                                                                                                        | `docs/runbooks/chrome-web-store-publish.md`, "Recovery and rollback" |
| VS Code            | Marketplace rollback steps                                                                                                                                                                                                                                                                                  | `docs/runbooks/vscode-marketplace-publish.md`, Rollback              |
| Desktop            | A published file is never replaced; fix forward with a higher version                                                                                                                                                                                                                                       | `audit/blockers/38-desktop-public-release.md:39-48`                  |

A rollback never reverts the database (`release-rollback.md`, "What the rollback does not do").

## 7. Monitoring after launch

The in-deployment detectors (health probe, error-budget burn, security anomalies, the Free
budget trip alert) are listed in `docs/runbooks/incident-response.md`, "What detects an outage".
Their only channel is email until a pager vendor exists (blocker 32). Whether production can send that email is unknown: delivery needs `RESEND_API_KEY` (`incident-response.md`, "Where the alert lands"), and F12 recorded no email provider key on 2026-09-16. Nothing outside
the deployment watches it until F12 is done. Severity, customer notice and postmortem follow the
same runbook; support handling follows `docs/runbooks/support-operations.md`.

## 8. Founder actions still pending for launch

From `audit/decisions/founder-actions.md` (impact as recorded there):

- **Release-blocking:** credential rotation; purge switch; legal text review; release
  environments (`macos-release`, Windows signing, VS Code identity); Google identity re-bind
  (Chrome); production Clerk origin for the Chrome item (blocker 35, founder step 2); minimum-age
  counsel confirmation (mobile stores); the development Clerk template and
  `CLERK_AUTHORIZED_PARTIES` (mobile); Anthropic account funding; the relay host and
  `ALLOWED_ORIGINS` (Remote Control, which is Coming soon under D-2026-12-01-12); the support
  mailbox part of F12 (`contact@` reaches an owner-confirmed reader).
- **Feature-blocking for Free:** QwenCloud attestation; OpenRouter top-up; the monitoring,
  notification and enterprise sign-in parts of F12.
- **Mobile store release (the entry records no impact level):** every step of "[Mobile] First store release" (pull request 602, the
  web deploy the phone needs, the first store-image build, real-iPhone checks, the iPad decision
  D2) and DEF-3226 store links, in `mobile-store-first-release.md` order.
- **Paid sales go-live, not before 2027-01-01:** Stripe live-mode cutover; in-app purchases stay
  deferred (founder-actions, "[Mobile] Selling plans in the app").

## 9. Open decisions for this plan

1. Whether Free checks may run on the released builds or in production, which the gate needs.
2. Whether the CLI and VS Code stay labelled Available now while the published CLI is 0.0.1
   (D-2026-12-01-11 against blocker 14).
3. When 2027-01-01 becomes a public date.
