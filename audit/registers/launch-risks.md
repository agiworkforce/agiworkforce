# Launch and business risks

Status: Current
Owner: Founder, with the engineering owner named on each risk
Last updated: 2026-12-26

Risks to the public Free launch (on Vercel and Neon since 2027-01-01, D-2027-01-01-01, not yet announced)
and to the business behind it. A defect lives in
`known-flaws.md`, a release blocker in `../blockers/`, a founder step in
`../decisions/founder-actions.md`; this register only names the exposure those items add up to,
and cites them. It holds no costs, prices or margins (D-2026-12-02-18); figures are in the private
business archive.

Likelihood is the chance the risk fires before or in the first month after launch; impact is what
it does if it fires. Both are judgements from the cited evidence, rated High, Medium or Low. LR-03,
LR-07, LR-08, LR-11 and LR-13 to LR-16 were read on 2026-12-26, the others on 2026-12-12. Delete a risk when its trigger can no longer fire, or when the founder accepts it in
`docs/decisions/`; update the rating when its evidence changes.

## LR-01 Free usage costs more than its ceiling allows

- Likelihood: Medium. Impact: High (unbudgeted inference spend, or Free refused for everyone).
- Owner: Billing.
- Rests on: Free is open to every account (D-2026-12-01-01) and stays at least as generous as Premium until
  2027-01-01 (D-2026-12-02-05), behind one shared daily stop (D-2026-12-02-08).
  Until migration 0515 is live a few accounts can empty the stop; 0515 keeps half of the day for accounts
  below their own share. Spend that bypasses or overshoots it: `WEB-FREE-GROUNDING-NOT-SWITCHABLE-01`,
  `BILLING-FREE-STOP-POSTED-AFTER-ADMISSION-01`. One network may use a quarter of the day once 0515 to 0517 are live, for chat only
  (`BILLING-FREE-NETWORK-CAP-PARTIAL-01`). Ordinary use against the ceiling is unmeasured
  (`BILLING-FREE-STOP-ORGANIC-TRIP-UNVERIFIED-01`). Rows are cited by ID in `known-flaws.md`.
- Mitigation in place: the shared stop fails closed and raises an alert for the founder
  (D-2026-12-02-08). The hold cap (0463) is applied; the applied-migration record says production is through 0486 as of
  2026-12-21 (`scripts/config/production-migrations-applied.json`). Open: delivering
  the alert, which needs a configured incident channel (F12); with 0516 an alert is raised for 30 days.
- Trigger: the shared stop trips before the end of a UTC day, or one account or network holds a
  large share of a day's Free spend.

## LR-02 Free throughput cannot meet launch traffic

- Likelihood: Medium. Impact: High (Free requests queue and time out at the launch peak).
- Owner: Billing, with Platform lead.
- Rests on: every metered Free admission writes one counter row. With 0515 the lock is held for less: on a Mac with
  400 accounts at once, admissions went from 98 to 242 a second and refusals from 159 to 2,953.
- Mitigation: that change, live with 0515. No load run on the production database sizes it (AGENTS.md section 8).
- Trigger: Free admission latency rises with concurrent Free sessions, or lock waits appear on the
  day's counter row.

## LR-03 The production database stops on its plan's allowance

- Likelihood: High. Impact: High (every signed-in surface loses its backend).
- Owner: Web + platform; the plan choice is the founder's.
- Rests on: production Neon is on the Free plan; on 2026-11-30 queries returned HTTP 402 for quota
  exceeded and `/api/health` answered 503 until the monthly reset
  (`../live-check/neon-free-plan-readiness.md:216`). The measured run rate exceeded the Free
  allowances (`NEON-FREE-TRANSFER-BUDGET-01`, `known-flaws.md`). Savings after the October changes
  are unmeasured (`neon-free-plan-readiness.md:185`). That was before any launch traffic.
  It happened again: on 2026-12-24 `/api/health` reported the database unavailable (21:56 and 21:57 UTC)
  and `POST /api/auth/device/code` answered 500 (21:54 UTC). The allowance is the likely cause, not
  confirmed: nobody has read the Neon dashboard. The founder chose to wait for the January reset, and
  the database is recorded as paused until about 2027-01-01 (`docs/work/mac-studio-first-run.md`).
- Mitigation: idle gating and caching are implemented (same file, `:60`); its status line says
  deployed while its remaining checks (`:142`) still ask to verify the serving release, so the
  production state is unverified here. The move to our own PostgreSQL ends the allowance
  (D-2026-12-25-02, prepared and not done; it brings LR-13). Until then a paid database plan is a founder
  spend decision (founder questions go to `../decisions/open-questions.md`).
- Trigger: a Neon quota warning, a 402 from the database, or `/api/health` reporting the database
  unavailable.

## LR-04 Exposed credentials are not yet rotated

- Likelihood: Medium. Impact: High (repository, DNS, storage, store account or update signing
  abused).
- Owner: Founder.
- Rests on: `SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01` (High, `known-flaws.md`; `founder-actions.md`,
  "Rotate the credentials printed on 2026-12-04"): four credentials, including a desktop update
  signing key, reached a session transcript and a model provider's context on 2026-12-04. Marked
  release-blocking.
- Mitigation: rotate all four and revoke the old ones; tell engineering which signing key it was.
- Trigger: any use of an old token, or an unexpected DNS, storage, repository or release change.

## LR-05 A store review rejects or delays a launch surface

- Likelihood: High. Impact: Medium (AGI Mobile, AGI Extension or AGI Desktop misses launch day; web
  still ships).
- Owner: Mobile maintainers, with the founder for console steps.
- Rests on: Google Play's rejection of 2026-11-26 reported a launch screen
  (`neon-free-plan-readiness.md:226`). The repaired
  build is not uploaded yet (`../../docs/runbooks/mobile-store-first-release.md`, section 2). iOS has owner steps App Store Connect enforces,
  and open items needing a legal view (`../live-check/ios-app-review-readiness-2026-12-03.md:25`,
  `:75`). The Chrome Web Store exact package is unaccepted
  (`../blockers/35-chrome-web-store-release-blockers.md`); desktop has its own blocker
  (`../blockers/38-desktop-public-release.md`); AGI Desktop and the VS Code extension wait on a CLI
  release carrying the never-run fix; the published 0.0.1 is not safe to announce
  (`../blockers/14-desktop-and-vscode-need-unpublished-cli.md`).
- Mitigation: submit early enough for at least one resubmission; review accounts on the Free plan
  (`ios-app-review-readiness-2026-12-03.md:33`).
- Trigger: a rejection notice, or a review still pending in the last week of December.

## LR-06 The company depends on one person

- Likelihood: Medium. Impact: High (incidents, store replies, rotations and founder-only steps wait
  until the founder is available).
- Owner: Founder.
- Rests on: "This is a one-person operation" (`docs/runbooks/business-continuity.md`,
  "Who owns an incident"). No pager
  vendor, possibly empty on-call rotation (`../blockers/32-incident-response-open-gaps.md`). No 24/7
  rotation and no declared RPO or RTO (`../blockers/34-business-continuity-open-gaps.md`). Agents
  own engineering, but accounts, money, production and external approvals stay with the founder
  (D-2026-12-02-02; `founder-actions.md`).
- Mitigation: runbooks written for someone who is not the author (`business-continuity.md`, the same
  section); `/status` states best-effort working-hours response (blocker 34).
- Trigger: a founder-only item that blocks a release for more than a few days, or an incident
  outside working hours.

## LR-07 An outage goes unseen

- Likelihood: Medium. Impact: High.
- Owner: Platform lead; the vendor choice is the founder's.
- Rests on: no external uptime monitor is set up (`INFRA-58`, High, `known-flaws.md`), so every working
  detector runs inside the deployment it measures (blocker 32). The code that reports to an outside
  monitor is implemented on main (`apps/web/lib/observability/uptime-heartbeat.ts`) and sends nothing
  until `AGI_UPTIME_HEARTBEAT_URL` holds the address of an outside account. Error reporting and alert
  channels wait on founder step F12 (`founder-actions.md`).
- Mitigation: the founder opens the outside account, sets the heartbeat address and adds a page monitor
  on `/privacy`, then runs the drill (`docs/runbooks/incident-response.md`, "External monitoring"). The
  page monitor must not poll `/api/health`, which keeps the database awake (blocker 32).
- Trigger: a user report of an outage that no alert raised, or a launch with the monitor still missing.

## LR-08 A model or search provider fails or runs out

- Likelihood: Medium. Impact: Medium (some models or tools unavailable; Free routes narrow).
- Owner: Platform lead.
- Rests on: a failed turn moves to another route of the same model, and only Auto may change model; no
  drill is recorded (`business-continuity.md`, "Recovery by dependency"). Web search has one declared provider (the same
  table). Free's Auto falls back to the Anthropic everyday family when its first model fails
  (`tierFallbackSlots` in `routing-policies.json`; decided on 2026-12-02 in
  `docs/decisions/2026-12-01-free-and-plan-limits.md`). It is seen in tests and not against live providers,
  and only for a chat on Auto: a model somebody picked is not swapped.
  Provider-funded Free models depend on an unverified console switch (`founder-actions.md`, "Verify
  provider-funded Free quota for launch"). The CLI tells an exhausted quota apart from
  a rate limit since 2026-12-29.
- Mitigation: a failover drill per route class; the QwenCloud attestation.
- Trigger: a provider's 402, 429 or quota error rate rising, or a family with no serving route.

## LR-09 Legal and policy text has no counsel review

- Likelihood: Medium. Impact: Medium (a store rejection, regulator inquiry or claim).
- Owner: Founder; legal text is drafted by Opus only (CLAUDE.md, "Owner overrides") and reviewed by
  the `legal-compliance-reviewer` specialist.
- Rests on: no counsel is retained; policy text follows the leaders' published policies in our own
  words, the stricter winning (D-2026-12-02-24). Open items written for counsel remain: minimum age,
  DPDP grievance facts and the breach notices (`founder-actions.md`, "Counsel review and grievance
  facts (DPDP)" and "Minimum-age policy"), privacy-policy wording and export compliance for iOS
  (`ios-app-review-readiness-2026-12-03.md:39`), licence and logo permissions (`:78`, `:79`),
  `WEB-PLACES-PROSE-STORED-01` (`known-flaws.md`). Certification and vendor contracts are unsigned:
  F15 (`founder-actions.md`).
- Mitigation: conservative wording, corrected when false (D-2026-12-02-23).
- Trigger: a store or regulator question about a policy, or a leader changing the policy we mirror.

## LR-10 A published promise is not kept in production

- Likelihood: Medium. Impact: Medium (privacy and trust claims a user can test).
- Owner: Web + platform; the setting is the founder's.
- Rests on: the deleted-items purge is off in production against the published 30-day window
  (`founder-actions.md`, "Turn on the deleted-items purge in production"; D-2026-12-02-16). Uploads
  get no malware scan, and no page may claim one (D-2026-12-01-10). The applied-migration record
  shows a production deploy with migrations through 0486 on 2026-12-21
  (`scripts/config/production-migrations-applied.json`); `/api/version` on the production
  origin reports the commit it serves.
- Mitigation: turn the purge on; deploy the launch build with its migrations before store builds.
- Trigger: a support question about a deleted item still present, or a page claiming behaviour the
  deployment lacks.

## LR-11 The public repository leaks business data

- Likelihood: High (the trigger has fired: figures are tracked today). Impact: Medium
  (competitors read costs, vendors or plans).
- Owner: Founder; every agent writing tracked files.
- Rests on: the repository is public on 2026-12-26, and cost and margin figures must leave the tree
  (D-2026-12-02-18). It is to become private by 2027-01-01 (D-2026-12-24-08, D-2026-12-25-02), which is
  prepared and not done. A tracked tracker still holds vendor bill figures
  (`DOCS-ECONOMICS-FIGURES-TRACKED-01`, `known-flaws.md`), and two decision records hold
  cost estimates (`docs/decisions/2026-12-24-private-repository-own-machines.md`,
  `docs/decisions/2026-12-25-zero-infrastructure-cost.md`).
- Mitigation: move those figures to the private archive; review new audit, decision and research files
  for figures before commit. Going private does not undo this: public forks stay public, and what was
  copied stays copied. The documents of the public export stay readable too
  (`docs/runbooks/public-front-repo.md`).
- Trigger: a cost, margin or unit-rate figure in any tracked file.

## LR-12 A leader ships what Free or a surface was meant to differentiate

- Likelihood: High. Impact: Medium (launch messaging and plan value go stale).
- Owner: Founder, with product.
- Rests on: ChatGPT, Claude and Gemini are the primary references (D-2026-12-02-01). The dated
  competitive baseline is announcements on or before 2026-09-21
  (`docs/product/competitive-guidance.md`, header "Research baseline"), with a refresh policy
  (section 3.3 "Freshness policy"); the newest leader record is
  `docs/research/leader-capability-gaps-2026-12-04.md`. Plan numbers are revised before checkout
  opens (D-2026-12-02-05).
- Mitigation: re-read the leaders' official pages for each launch claim in December, dated.
- Trigger: a leader changes its free tier, model access or a surface the launch copy compares
  against.

## LR-13 After the move, one machine carries the whole product

- Likelihood: High. Impact: High (a stop reaches every signed-in surface, and up to a day of data can be
  lost).
- Owner: Founder for the machine; Platform lead for the server software.
- Rests on: the web app, database, cache and relay are to run on one Mac Studio at a later date the
  founder names (D-2026-12-25-02, D-2027-01-01-01). It is prepared, and nothing of it has run on a Mac
  (`docs/work/mac-studio-first-run.md`). No second machine takes over, a power cut lasts until somebody
  types the password, and copies are made once a night (`docs/runbooks/self-host.md`, "What is weaker
  than today"). Its open gaps are in `../blockers/34-business-continuity-open-gaps.md`. The operator
  checklist asks for 30 days' notice to business customers before their data moves, which puts the
  earliest day after the planned one (`docs/compliance/server-operator-checklist.md`, "Do we have to
  tell customers first?").
- Mitigation: rehearse a restore and a return to the old version before the switch; run the outside
  monitor first (LR-07); keep Vercel and Neon as the way back until two calm weeks have passed
  (`docs/MAC_STUDIO_SETUP.md`; steps in `docs/runbooks/self-host.md`, "Going back to Vercel"). A rented server is the prepared alternative.
  The founder decides about the notice.
- Trigger: the switch is planned before a restore has been rehearsed, a nightly backup fails, or a stop
  waits for somebody to reach the machine.

## LR-14 Several large changes land on the same day

- Likelihood: High (their dates coincide today). Impact: High (a fault has many possible causes, and going
  back on one change can break another).
- Owner: Founder for the order; release-manager for the plan.
- Rests on: about 2027-01-01 the database returns, migrations 0487 and later are applied, everything merged
  since pull request 732 is served for the first time, the product moves to another machine (LR-13), the
  repository becomes private (LR-16), and the Free launch is due (LR-15). The order is
  settled since 2026-12-29 (D-2026-12-29-01): the move, two calm weeks, the Free launch. The database's
  return, the migrations, the first serving of `main` and the move still meet on one day. The order matters: code from
  `main` served before 0488 fails every paid turn that uses tools, tasks or Deep Research, before 0489 it
  stores no feedback, and before 0490 no account deletion finishes. Deleting a project (0494), live voice
  (0496) and the early end of a plan (0500) fail in the same way. Nothing refuses that order in a deploy by hand
  (`docs/runbooks/release-rollback.md`, "Deploying by hand: migrations first"). A return to an older
  version does not take the database back.
- Mitigation: one change at a time, each with its own check and its own way back, in the order of the launch
  plan (`docs/runbooks/public-launch.md`). One pair stays together: the policy pages on `main` describe
  our own server, so that code goes live with the move, or its policy text is held back (same section of
  the launch plan). Run the smoke path of `docs/qa/INDEX.md` on a local build of the same commit before
  each one; the live service is checked by the runbook of that change.
- Trigger: two of these changes are planned for one day, or the next one starts before the check of the
  last one is recorded.

## LR-15 The launch falls on the day the database comes back

- Likelihood: Low since the launch follows the move by two calm weeks (D-2026-12-29-01). Impact: High (new
  people meet a sign-in or a first answer that nobody has tried in production).
- Owner: Founder, with release-readiness-auditor for the verdict.
- Rests on: the first target, 2027-01-01, was about the day the paused database answers again. No Free
  journey is recorded as seen working in production on any surface
  (`knowledge-base/70-qa/start-here/free-launch-readiness.md`), the code on `main` has never met the
  production database, and launch traffic would use the new month's allowance while its size under
  traffic is unknown (LR-03). No flow in `docs/qa/` is marked as watched on a first run.
- Mitigation: treat the target as a goal and not as a date. Launch after the released build has its own
  record for sign-up, a first answer, history and limits (`docs/product/requirements.md`, section 23.4),
  and after the founder has said that Free checks may run on it.
- Trigger: a public date is given, or a label changes to available, before those records exist.

## LR-16 Going private removes the protections of `main` and of releases

- Likelihood: High (it follows from the Free plan). Impact: Medium (an unchecked merge, or a release that
  stops half way).
- Owner: Founder for the switch; devops-engineer for the workflows.
- Rests on: on GitHub Free a private repository has no enforced ruleset, no merge queue, no environment
  secrets and no code scanning (`docs/runbooks/private-repository.md`, "Know before you switch"). GitHub
  then starts no check by itself (D-2027-01-01-02), and the public CLI download answers 404 until files are served
  from our own store.
- Mitigation: move the downloads and prove `pnpm checks` in a cloud session before the switch; merge only when it
  is green on the commit; sign releases on the Mac; never store a release key as a repository secret.
- Trigger: a merge without a green `pnpm checks`, or a failed install from the published address.
