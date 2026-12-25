# Launch and business risks

Status: Current
Owner: Founder, with the engineering owner named on each risk
Last updated: 2026-12-12

Risks to the public Free launch (the founder's internal target of 2027-01-01, not yet announced)
and to the business behind it. A defect lives in
`known-flaws.md`, a release blocker in `../blockers/`, a founder step in
`../decisions/founder-actions.md`; this register only names the exposure those items add up to,
and cites them. It holds no costs, prices or margins (D-2026-12-02-18); figures are in the private
business archive.

Likelihood is the chance the risk fires before or in the first month after launch; impact is what
it does if it fires. Both are judgements from the cited evidence, re-read on 2026-12-12, rated High, Medium
or Low. Delete a risk when its trigger can no longer fire, or when the founder accepts it in
`docs/decisions/`; update the rating when its evidence changes.

## LR-01 Free usage costs more than its ceiling allows

- Likelihood: Medium. Impact: High (unbudgeted inference spend, or Free refused for everyone).
- Owner: Billing.
- Rests on: Free is open to every account (D-2026-12-01-01) and stays at least as generous as Premium until
  2027-01-01 (D-2026-12-02-05), behind one shared daily stop (D-2026-12-02-08).
  `BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01` (High, `known-flaws.md`): a few accounts can empty the
  stop. Spend that bypasses or overshoots it: `WEB-FREE-GROUNDING-NOT-SWITCHABLE-01`,
  `BILLING-FREE-STOP-POSTED-AFTER-ADMISSION-01`. The per-network cap is unset and partial
  (`BILLING-FREE-NETWORK-CAP-PARTIAL-01`). Ordinary use against the ceiling is unmeasured
  (`BILLING-FREE-STOP-ORGANIC-TRIP-UNVERIFIED-01`). Rows are cited by ID in `known-flaws.md`.
- Mitigation in place: the shared stop fails closed and raises an alert for the founder
  (D-2026-12-02-08). The hold cap (0463) is applied; the applied-migration record says production is through 0486 as of
  2026-12-21 (`scripts/config/production-migrations-applied.json`). Open: the
  founder's call on shared-stop abuse (that row's notes); delivering the alert, which needs a
  configured incident channel (`BILLING-FREE-STOP-ALERT-RETRY-WINDOW-01`; F12).
- Trigger: the shared stop trips before the end of a UTC day, or one account or network holds a
  large share of a day's Free spend.

## LR-02 Free throughput cannot meet launch traffic

- Likelihood: Medium. Impact: High (Free requests queue and time out at the launch peak).
- Owner: Billing, with Platform lead.
- Rests on: `BILLING-FREE-DAY-COUNTER-SERIALISES-01` (`known-flaws.md`): every metered Free
  admission locks one counter row. No load run sizes it (AGENTS.md section 8).
- Mitigation: a sharded or batched counter sized by a load run (that row's notes).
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
  confirmed: nobody has read the Neon dashboard. The founder chose to wait for the January reset.
- Mitigation: idle gating and caching are implemented (same file, `:60`); its status line says
  deployed while its remaining checks (`:142`) still ask to verify the serving release, so the
  production state is unverified here. A paid database plan is a founder spend decision (founder
  questions go to `../decisions/open-questions.md`).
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
  (`neon-free-plan-readiness.md:226`). Play has no phone screenshots
  (`../blockers/36-android-store-screenshots.md`). iOS has owner steps App Store Connect enforces,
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
- Rests on: "This is a one-person operation" (`docs/runbooks/business-continuity.md:201`). No pager
  vendor, possibly empty on-call rotation (`../blockers/32-incident-response-open-gaps.md`). No 24/7
  rotation and no declared RPO or RTO (`../blockers/34-business-continuity-open-gaps.md`). Agents
  own engineering, but accounts, money, production and external approvals stay with the founder
  (D-2026-12-02-02; `founder-actions.md`).
- Mitigation: runbooks written for someone who is not the author (`business-continuity.md:201`);
  `/status` states best-effort working-hours response (blocker 34).
- Trigger: a founder-only item that blocks a release for more than a few days, or an incident
  outside working hours.

## LR-07 An outage goes unseen

- Likelihood: Medium. Impact: High.
- Owner: Platform lead; the vendor choice is the founder's.
- Rests on: no external uptime monitor (`INFRA-58`, High, `known-flaws.md`); every detector runs
  inside the deployment it measures (blocker 32). Error reporting and alert channels wait on founder
  step F12 (`founder-actions.md`).
- Mitigation: an external monitor polling `/api/health`, which needs no code (blocker 32).
- Trigger: a user report of an outage that no alert raised.

## LR-08 A model or search provider fails or runs out

- Likelihood: Medium. Impact: Medium (some models or tools unavailable; Free routes narrow).
- Owner: Platform lead.
- Rests on: routing fails over within a family, with no recorded drill
  (`business-continuity.md:105`). Web search has one declared provider (`:106`). Free's Auto falls
  back to the Anthropic everyday family when the OpenAI route is unavailable
  (`docs/decisions/2026-12-01-free-and-plan-limits.md:81`). Provider-funded Free models depend on an
  unverified console switch (`founder-actions.md`, "Verify provider-funded Free quota for launch").
  The CLI treats an exhausted quota as a temporary rate limit (`CLI-QUOTA-429-AS-RATE-LIMIT-01`,
  `known-flaws.md`).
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

- Likelihood: High (the trigger has fired: figures below are tracked today). Impact: Medium
  (competitors read costs, vendors or plans).
- Owner: Founder; every agent writing tracked files.
- Rests on: the repository stays public and cost or margin figures leave the tree (D-2026-12-02-18).
  A tracked tracker still holds vendor bill figures (`../live-check/neon-free-plan-readiness.md`,
  "Owner-requested Fly shutdown").
- Mitigation: move those figures to the private archive; review new audit and research files for
  figures before commit.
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
