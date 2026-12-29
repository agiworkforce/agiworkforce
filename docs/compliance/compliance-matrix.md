# Compliance matrix

Status: Draft working matrix; not legal advice; no counsel has reviewed it
Owner: Legal/compliance
Last updated: 2026-12-26

One row per legal regime or obligation family that bears on AGI Workforce, with what the product
does today, what is missing and what only a qualified professional can settle. It is an index over
the owners that already hold the detail, not a second copy of them:

- regional applicability, the country gate, the age rule and the dated research IDs (`R-*`, `E01`
  to `E12`, `DIST-*`, `AGE-01`, `FRESH-*`) live in [global-distribution.md](global-distribution.md);
  the primary-text reads behind them (`EUUK-*`, `USAM-*`, `PROVIDER-*`) live in the
  [research ledger](../research/global-distribution-research-2026-10-05.md);
- what each public trust row claims and its proof live in [trust-claims.json](trust-claims.json);
- every store, its data class and its maximum age live in
  [RETENTION_MATRIX.md](../architecture/RETENTION_MATRIX.md); retention posture and its gaps in
  [security.md section 5](../security/security.md#5-data-retention-erasure-and-legal-hold);
- recipients of personal data live in [`/subprocessors`](../../apps/web/app/subprocessors/page.tsx);
- accessibility gates, their coverage and the conformance plan live in
  [accessibility.md](accessibility.md);
- what the founder must do, file or decide lives in
  [founder-actions.md](../../audit/decisions/founder-actions.md); open defects in
  `audit/registers/known-flaws.md`.

This matrix adds substance only where those owners are silent: accessibility law, consumer and
subscription law, copyright, app-store policy, marketing mail, AI-specific rules and enterprise
contracts. It claims no compliance, certification, audit or legal sufficiency, and no row is a
legal conclusion. No counsel is retained (D-2026-12-02-24 in
[founder decisions](../decisions/2026-12-02-founder-decisions.md)).

## How to read a row

**Status** is one or more of: not assessed, potentially applicable, applicability confirmed, gap
identified, in progress, evidence available, requires external professional review. A row with a
non-empty Gaps line says gap identified; in progress is used only with a cited open work item. No
row says applicability confirmed: that is a legal conclusion this file leaves to counsel.

**Every claim carries one label:**

- `[code: path:line]`, or `[code: path, section]`, verified in code or a repository document in this worktree, on the date the
  review paragraph below gives for that row, including a line of
  `audit/ledger/verification-records.jsonl` whose method is not runtime;
- `[runtime: id]` verified at runtime, an id in `audit/ledger/verification-records.jsonl` whose
  method is runtime;
- `[source: URL, date]` documented by a source opened on that date. A research-ledger read is cited
  as `[source: ID, URL, ledger verified 2026-10-04]`, the original verification date every ledger
  record inherits unless a `FRESH` record says otherwise
  `[code: docs/research/global-distribution-research-2026-10-05.md:34-36]`; verifier commentary
  (`*-N*` IDs) is cited by its ledger line as `[code: ...]`. A law-firm or news page is marked
  `[source (secondary): URL, date]`;
- `[inferred]` reasoning from the above, or general knowledge not checked against a primary text:
  verify before relying on it;
- `[unknown]` no repository file or opened source answers it.

**Requirements lines are `[inferred]` summaries** unless they carry their own label. Article and
section numbers in them come from general knowledge unless a ledger ID is cited. **An unlabelled
absence in a Gaps or Evidence line** ("no audit", "no memo", "not drilled") means a search of the
repository on that row's review date found nothing; it is `[unknown]` whether such a record exists outside
the repository.

**Review of 2026-12-05.** The time-bound rows (CM-05, CM-06, CM-07, CM-09, CM-13) were checked
against official sources opened that day, and CM-13 gained the extension stores. In CM-13 only
the Chrome Web Store and VS Code requirements rest on opened sources; the Apple App Store and
Google Play requirements were not checked against those stores' current policies and stay
`[inferred]`. Repository citations in the other rows are from the 2026-12-04 review and were not
all reopened. Reopened on 2026-12-05: the counts in CM-04, the runtime paragraph below, CM-09,
the CM-13 extension citations and every `audit/decisions/founder-actions.md` line range (four
had drifted and were re-pointed, each now named with its entry title). EUR-Lex returned an empty
page on 2026-12-04 but served Directive (EU) 2019/882 on 2026-12-05; the AI Act dates now also
rest on the Commission's AI Act page (CM-07).

**Review of 2026-12-26.** Only these were reopened: the UK subscription dates in CM-08, the record of
processing in CM-02, and the citations into `docs/security/security.md` and `audit/decisions/founder-actions.md`, which
now name a section or an entry instead of a line. The other line numbers date from the reviews above and
some have moved; find the statement by its subject before you rely on one.

**Runtime evidence.** Of the 178 records in `audit/ledger/verification-records.jsonl` (read on
2026-12-05), the ones this matrix relies on are:

- two adult answers to the mobile age gate: a run that also grants provider-sharing consent
  `[runtime: S3.01, mobile, 2026-12-05, pass]` and an Android release smoke that entered a
  synthetic adult age `[runtime: test:apps/mobile/scripts/release/android-smoke.sh, 2026-11-30, pass]`;
- three web records of the cookie banner's layout and policy link, two of them partial and
  superseded the same day by a pass `[runtime: S2.01, web, 2026-12-05, pass]`; they check
  presentation, not what consent is stored;
- accessible descriptions on three settings fields (CM-09).

None covers data export, account erasure, an under-18 answer, cookie-consent storage, consent
withdrawal, a refund or withdrawal request, or an unsubscribe. Other implementation statements below are code
or document level, not seen working.

## Status at a glance

Each row's full entry below holds its evidence. "Code" means implemented and statically cited;
"tested" means an automated gate has been seen passing; "runtime" means a verification record
exists.

| Row   | Obligation                       | Status                                                                        | Evidence level                                                    | Launch-blocking gap (P0)                             |
| ----- | -------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| CM-01 | India DPDP                       | potentially applicable; gap identified; requires external professional review | code                                                              | none (commences May 2027)                            |
| CM-02 | EU GDPR and ePrivacy             | potentially applicable; gap identified; requires external professional review | code                                                              | Article 27 representative decision                   |
| CM-03 | UK GDPR, PECR, Online Safety Act | potentially applicable; gap identified; requires external professional review | code                                                              | UK representative decision                           |
| CM-04 | FTC Act section 5 accuracy       | potentially applicable; gap identified                                        | code; static review partial                                       | 28 trust rows go stale on 2026-12-20                 |
| CM-05 | CCPA and CPRA, Texas, states     | potentially applicable; gap identified; requires external professional review | code                                                              | Texas applicability; sale or share reading           |
| CM-06 | COPPA, 18 and over               | potentially applicable; gap identified; requires external professional review | code; runtime for the adult path only                             | none                                                 |
| CM-07 | EU AI Act, other AI rules        | potentially applicable; gap identified; requires external professional review | code                                                              | text marking position; DEF-0736 wording              |
| CM-08 | Subscriptions and billing        | potentially applicable; gap identified                                        | code                                                              | only if repricing is planned at or before launch     |
| CM-09 | Accessibility                    | potentially applicable; gap identified                                        | tested on five public routes and sign-in; runtime on three fields | none                                                 |
| CM-10 | Copyright                        | gap identified                                                                | code                                                              | DMCA designated agent                                |
| CM-11 | Retention and deletion           | gap identified                                                                | code                                                              | soft-delete purge lever                              |
| CM-12 | Marketing mail                   | potentially applicable; gap identified                                        | code (unsubscribe route tests)                                    | none                                                 |
| CM-13 | App and extension stores         | potentially applicable; gap identified; requires external professional review | code and listing documents                                        | label reconciliation and store review before release |
| CM-14 | Enterprise contracts             | gap identified; requires external professional review                         | code                                                              | none until a first contract                          |
| CM-15 | Breach notification              | gap identified                                                                | written procedure, not drilled                                    | none                                                 |

**Company facts this file does not hold.** Revenue, users per jurisdiction, headcount, turnover
and state of formation decide several thresholds below. They are not in the public repository
(D-2026-12-02-18), and every row that depends on them says so.

**Priority** is for the public launch, which follows the move to the Mac Studio (D-2026-12-29-01): P0 settled, or accepted in writing by the
founder, before launch; P1 within the first quarter after launch or before the named effective
date or trigger; P2 when a trigger (a threshold, a new market, a first enterprise contract) occurs.

## Data flows every row relies on

Summarised; each line names its owner.

- **Three trust boundaries.** Local sends nothing to AGI; BYOK goes from the client to the user's
  own provider; Managed Cloud is processed by AGI and its recipients. The privacy screen assigns
  Local Mode and BYOK to the CLI `[code: apps/web/features/settings/sections/PrivacySection.tsx:495-496]`.
- **Recipients.** From the move of D-2026-12-25-02, the app, the database and the rate-limit store
  run on AGI's own server in the United States ([what its operator must have](server-operator-checklist.md));
  the sign-in service is in the United States; all traffic, object storage and encrypted backups go
  through Cloudflare, listed as Global edge; payments, error reports,
  sandbox, push and over-the-air updates, transactional mail, web search, maps,
  video generation, the model providers and gateways serving Cloud chat, and marketing-site
  analytics `[code: apps/web/app/subprocessors/page.tsx:34-209]`. One row names Singapore for a
  provider's international endpoint and one the European Union for geocoding
  `[code: apps/web/app/subprocessors/page.tsx:129-130,199]`.
- **PostHog.** Product-analytics code for PostHog exists and loads only after analytics consent,
  and only once the cookie notice is dated after 2026-12-04
  `[code: apps/web/shared/lib/posthog-analytics.ts:34-53]`. `/subprocessors` does not name PostHog
  yet, on purpose: a test fails if the cookies date moves while `/subprocessors` lacks a PostHog
  row under a later date `[code: apps/web/shared/lib/__tests__/posthog-disclosure.test.ts:12-14,27-37]`.
  This is a guarded hold, not an open gap. Whether CI runs that test was not checked in this review.
- **Storage exposure.** New uploads and generated files go to a private bucket. Profile pictures and
  files stored before that change can be in a public bucket and open without sign-in if the storage
  address is obtained `[code: apps/web/lib/server/media-storage.ts]`.
- **Retention.** Account erasure scheduled 24 hours after request
  `[code: apps/web/app/privacy/page.tsx:1482]`; deleted chats, messages, artifacts and projects
  purged after 30 days only when the soft-delete purge lever is on, which it is not by default
  `[code: apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:21-27]`; credit
  transactions 2922 days `[code: docs/architecture/RETENTION_MATRIX.md:83]`; security audit log
  90 days `[code: docs/architecture/RETENTION_MATRIX.md:225]`.
- **Device storage and GPC.** Analytics stays off until consent; a Global Privacy Control signal
  is recorded as a refusal `[code: apps/web/app/cookies/page.tsx:393-394]`.
- **Entity.** AGI Automation LLC, "a United States limited liability company", Texas governing
  law and venue, notices through a Texas registered agent
  `[code: apps/web/lib/legal-constants.ts:1-5,23-25]`. The state of formation is not in the
  repository `[unknown]`.

## CM-01 India: Digital Personal Data Protection Act 2023 and DPDP Rules 2025

- **Jurisdiction:** India. Regional detail: `R-IN`, `E10`, `INDIA-OPS-01` in global-distribution.md.
- **Applicability test:** processing digital personal data in India, or outside India in
  connection with offering goods or services to data principals in India `[inferred]`; India is
  not on the refused list (DIST-01) `[code: docs/compliance/global-distribution.md:66-75]`.
- **Commencement:** notice, consent, children, Significant Data Fiduciary and penalty provisions
  commence 18 months after the Gazette of 13 November 2025, that is 13 or 14 May 2027
  `[source: FRESH-04, G.S.R. 843(E), https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf, opened 2026-10-05]`.
- **Product activities and data flows:** account identity, chats and files, consent records,
  data-rights requests, Cloud inference including the Singapore endpoint, transactional mail.
- **Requirements (summary):** itemised notice; specific consent withdrawable as easily as given;
  notice in English or a scheduled language on request; security safeguards and breach intimation
  to the Board and affected people; erasure when the purpose ends; grievance redressal; verifiable
  parental consent for anyone under 18; more for a notified Significant Data Fiduciary.
- **Current implementation:** an India notice with a grievance section
  `[code: apps/web/app/privacy/india/page.tsx:35,48]`; consent ledger with notice revision and
  surface, and rights intake (trust-claims rows "DPDP (India): consent under s.6" and "data
  principal rights") `[code: docs/compliance/trust-claims.json:376-434]`; 18 and over, so parental
  consent is not sought `[code: docs/compliance/trust-claims.json:461-501]`; grievance designate
  null `[code: apps/web/lib/legal-constants.ts:48-50]`; 30-day response target
  `[code: apps/web/lib/legal-constants.ts:61]`.
- **Gaps:** no named Grievance Officer, an open founder action, "[Legal] Counsel review and grievance facts
  (DPDP)" `[code: audit/decisions/founder-actions.md]`; notice in English only, a row with no proof
  `[code: docs/compliance/trust-claims.json:505-515]`; no Indian residency and none claimed; no
  runtime proof of consent withdrawal or a fulfilled request; the bulk breach-notice primitive
  "has never been used in an incident, and it has not been drilled"
  `[code: docs/runbooks/personal-data-breach.md:233-237]`.
- **Evidence needed:** recorded runs of consent grant and withdrawal and of an erasure request; a
  dated decision on the grievance contact; a decision on notice languages.
- **Priority:** P1 (before May 2027). **Status:** potentially applicable; gap identified;
  requires external professional review.
- **Counsel questions:** is a self-declared age with the operating-system age range enough to
  treat the service as not processing children's data; is AGI an intermediary or e-commerce entity
  under the IT Rules and consumer rules; must a named individual be the grievance contact.

## CM-02 European Union and EEA: GDPR, and the ePrivacy Directive for device storage

- **Jurisdiction:** EU and EEA. Regional detail: `R-EEA`, `R-EEA-NATIONAL`, `DIST-02`, `REP-01`.
- **Applicability test:** Article 3(2), offering services to people in the Union or monitoring
  their behaviour there `[source: FRESH-01, https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng, opened 2026-10-05]`.
  The owner opened EEA sign-up on 2026-10-07 `[code: docs/compliance/global-distribution.md:87-92]`.
- **Product activities and data flows:** every Cloud flow above; transfers to the United States
  and Singapore; web analytics and device storage.
- **Requirements (summary):** a lawful basis per purpose and collection-time notice; rights
  answered within one month; processor contracts; records of processing; security; breach notice
  to the authority within 72 hours and to people at high risk; impact assessment where processing
  is high risk; a transfer mechanism; an EU representative unless an exception applies; consent
  before non-essential device storage.
- **Current implementation:** a per-purpose basis table with legitimate-interest balancing
  `[code: apps/web/app/privacy/page.tsx:1222-1233]`; self-serve export and deletion
  `[code: apps/web/app/privacy/page.tsx:1474-1483]`; Standard Contractual Clauses with UK and Swiss
  adaptations stated in the DPA `[code: apps/web/app/privacy/page.tsx:1597-1604]`; breach procedure
  against a 72-hour clock `[code: apps/web/app/privacy/page.tsx:1410-1417]`; no representative,
  said publicly `[code: apps/web/app/privacy/page.tsx:1605-1610]`; consent-gated analytics with GPC
  `[code: apps/web/app/cookies/page.tsx:393-394]`.
- **Gaps:** no Article 27 representative while the EEA is open, recorded in the founder actions
  "[Production env] Email sender and purge switch" and put to counsel in "[Legal] Counsel questions
  from the public website audit", question 1
  `[code: audit/decisions/founder-actions.md]`; the record of
  processing is a draft no counsel has read `[code: docs/compliance/records-of-processing.md]`; no
  impact assessment under `docs/` (searched for "DPIA" and "impact assessment" on 2026-12-04, and for
  "impact assessment" under `docs/compliance/` and `docs/security/` on 2026-12-26)
  `[unknown whether one exists outside the repository]`; individual breach notice
  depends on mail sent by hand `[code: apps/web/app/privacy/page.tsx:1425-1435]`; the public
  bucket; executed clauses with each recipient are contracting facts outside the repository
  `[unknown]`.
- **Evidence needed:** representative appointment or a written exception analysis; a reviewed record of
  processing; an impact assessment covering agents, memory, connectors and the Chrome extension;
  a recorded rights-request run.
- **Priority:** P0 for the representative decision; P1 for the rest.
  **Status:** potentially applicable; gap identified; requires external professional review.
- **Counsel questions:** does an Article 27 exception apply; is the public bucket an adequate
  security measure; is each legitimate-interest balancing in the basis table sound.

## CM-03 United Kingdom: UK GDPR, Data (Use and Access) Act 2025, PECR, Online Safety Act

- **Jurisdiction:** UK. Regional detail: `R-UK`, `FRESH-02`, `DIST-03`.
- **Applicability test:** UK GDPR Article 3(2), as for the EU; GB is outside the web block set
  `[code: docs/compliance/global-distribution.md:106-108]`.
- **Product activities and data flows:** as CM-02.
- **Requirements (summary):** as CM-02, plus a UK representative unless an exception applies; PECR
  for device storage and marketing mail; an assessment of whether children are likely to access an
  adults-only service `[source: FRESH-02, ICO guidance, opened 2026-10-05]`. The Data (Use and
  Access) Act 2025 amends UK GDPR and PECR in stages; commencement of each part was not checked.
- **Current implementation:** the CM-02 policy set; UK, EU and Swiss complaint rights named
  `[code: apps/web/app/privacy/page.tsx:1534-1536]`.
- **Gaps:** no UK representative, "[Production env] Email sender and purge switch"
  `[code: audit/decisions/founder-actions.md]`; no written
  child-access assessment; Online Safety Act classification open (R-UK).
- **Evidence needed:** representative decision; child-access assessment; classification note.
- **Priority:** P0 for the representative decision; P1 otherwise. **Status:** potentially
  applicable; gap identified; requires external professional review.
- **Counsel questions:** which Data (Use and Access) Act changes are in force on 2027-01-01; do
  shared links or web search make AGI a user-to-user or search service.

## CM-04 United States federal: FTC Act section 5 privacy and security representations

- **Jurisdiction:** United States.
- **Applicability test:** practices affecting United States consumers; deceptive or unfair
  privacy and security statements `[inferred]`.
- **Product activities and data flows:** every public policy, trust and security page.
- **Requirements (summary):** every public statement true; security reasonable for what is promised.
- **Current implementation:** claim ledgers and guards `check:trust-claims`,
  `check:privacy-claims`, `check:security-claims` (README rules 2 and 4); no certification claimed
  `[code: docs/compliance/trust-claims.json:150-244]`; a trust review of every `/trust` row on
  2026-12-01, method static, outcome partial, which excludes "the GDPR, CCPA and DPDP legal
  statements beyond their code mechanisms" `[code: audit/ledger/verification-records.jsonl:68]`.
- **Gaps:** review cadence is 90 days `[code: docs/compliance/trust-claims.json:3]` and 28 of the
  39 rows still carry `reviewedOn` 2026-09-21 (counted again on 2026-12-05, for example
  `[code: docs/compliance/trust-claims.json:14]`); the guard compares the current time with that
  date and fails once more than 90 days have passed, that is from 2026-12-20 UTC, before launch
  `[code: scripts/check-trust-claims.mjs:166,178,193]`. The GDPR, CCPA and DPDP legal statements
  were outside the 2026-12-01 review. The acceptable-use statement in CM-07 contradicts the code.
- **Evidence needed:** the 28 rows re-checked against their evidence and their `reviewedOn` moved;
  the excluded legal statements reviewed; a full pass of the claim guards on the release commit.
- **Priority:** P0. **Status:** potentially applicable; gap identified.
- **Counsel questions:** none; this is accuracy work.

## CM-05 United States state privacy: California CCPA and CPRA, Texas and other comprehensive laws

- **Jurisdiction:** California, Texas and other states. Regional detail: `R-US-STATES`.
- **California applicability test:** a for-profit business doing business in California that
  exceeds the adjusted gross-revenue figure, or buys, sells or shares the personal information of
  100,000 or more consumers or households, or earns half its revenue from selling or sharing it
  (Civ. Code 1798.140(d)); opt-in for sale or sharing under 16 (1798.120(c))
  `[source: USAM-S22, https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1798.120, ledger verified 2026-10-04]`.
  Company figures `[unknown]` here. Updated regulations, including risk assessments,
  cybersecurity audits and automated decisionmaking, took effect on 2026-01-01
  `[source: https://cppa.ca.gov/regulations/ccpa_updates.html, opened 2026-12-04]`. The Agency's
  announcement gives the phase-in: automated-decisionmaking duties for businesses using it to make
  significant decisions from 2027-01-01; risk assessments from 2026-01-01, with an attestation and
  summary due to the Agency by 2028-04-01; cybersecurity-audit certifications due from 2028-04-01
  to 2030-04-01 by revenue tier
  `[source: https://cppa.ca.gov/announcements/2025/20250923.html, opened 2026-12-05]`. AGI's
  product makes no decision about a consumer's finances, housing, employment, education or health
  that the repository shows `[inferred]`, so the 2027-01-01 date is unlikely to bite at launch.
- **Texas:** the Texas Data Privacy and Security Act reaches a business that conducts business in
  Texas or serves Texans, processes or sells personal data, and is not a small business as the US
  Small Business Administration defines it; a small business still may not sell sensitive data
  without consent `[inferred: statute not opened]`. With Texas law and a Texas notice address it is
  the state law most likely to reach AGI first `[inferred]`.
- **Other states:** comprehensive laws in, among others, Virginia, Colorado, Connecticut, Utah,
  Oregon, Montana, Iowa, Delaware, Nebraska, New Hampshire, New Jersey, Tennessee, Minnesota and
  Maryland, with Indiana, Kentucky and Rhode Island from 2026; most use consumer-count thresholds,
  Nebraska and Texas a small-business test `[inferred: no statute opened]`.
- **Product activities and data flows:** all Cloud flows; marketing-site analytics; mobile labels.
- **Requirements (summary):** notice at collection with retention per category; rights to know,
  delete, correct and port; opt-out of sale, sharing and targeted advertising; GPC as an opt-out
  where required; sensitive-data limits; appeals; processor contracts; assessments for some
  processing.
- **Current implementation:** rights table with a 45-day period and an appeal path
  `[code: apps/web/app/privacy/page.tsx:1508-1531]`; "we do not sell or share personal
  information" `[code: apps/web/app/privacy/page.tsx:1535-1537]`; GPC honoured
  `[code: apps/web/app/cookies/page.tsx:393-394]`; sensitive-data statement
  `[code: apps/web/app/privacy/page.tsx:1558-1570]`.
- **Gaps:** whether marketing-site analytics is "sharing" is an open legal reading
  `[code: docs/compliance/trust-claims.json:323]`; the Android data-safety file declares data types
  shared under Google's definition `[code: apps/mobile/store-listing/android/data-safety.json:7,39]`,
  a different definition from the CCPA's, so counsel, not wording, reconciles the two; any future
  advertising feature reopens the sale and share analysis `[inferred]`.
- **Evidence needed:** a private threshold worksheet; a recorded rights-request run; the analytics
  configuration showing advertising features off.
- **Priority:** P0 for Texas applicability and the sale or share reading; P2 for California until
  a threshold is met. **Status:** potentially applicable; gap identified; requires external
  professional review.
- **Counsel questions:** is AGI a small business under the Texas Act; does marketing-site
  analytics amount to sharing; must an assessment exist before launch.

## CM-06 Children's privacy: COPPA and the 18 and over policy

- **Jurisdiction:** United States federal; state and foreign child rules are in `AGE-01` and the
  regional rows of global-distribution.md.
- **Applicability test:** a service directed to children under 13, or actual knowledge of
  collecting from one; a general-audience service with neutral screening is treated differently
  `[source: FRESH-03, https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions, opened 2026-10-05]`.
  The amended COPPA Rule took effect on 2025-06-23 and regulated entities had until 2026-04-22 to
  comply, except three safe-harbour provisions
  `[source: Federal Register final rule of 2025-04-22, https://www.govinfo.gov/content/pkg/FR-2025-04-22/html/2025-05904.htm, opened 2026-12-05]`;
  the amended rule is therefore in force for the launch.
- **Product activities and data flows:** the age question after sign-up, mobile age range, the
  eligibility decision record.
- **Requirements (summary):** no collection from a known child under 13 without verifiable
  parental consent; deletion on discovery.
- **Current implementation:** 18 and over on every consumer surface; a neutral age question; the
  server keeps only the decision; mobile uses the operating-system age range where available; a
  known under-18 account cannot use Cloud `[code: apps/web/app/privacy/page.tsx:1620-1700]`, with
  the tests in `[code: docs/compliance/trust-claims.json:478-499]`.
- **Gaps:** age is self-declared; API-key calls are not asked
  `[code: apps/web/app/privacy/page.tsx:1670]`; a reported child's data is deleted on email request,
  not a tracked workflow `[code: apps/web/app/privacy/page.tsx:1627-1629]`; the runtime records
  are both adult answers on mobile `[runtime: S3.01, mobile, 2026-12-05, pass]`
  `[runtime: test:apps/mobile/scripts/release/android-smoke.sh, 2026-11-30, pass]`, so neither
  gate has been seen refusing an under-18 answer.
- **Evidence needed:** recorded runs of the web and mobile gates with an under-18 answer, and of the
  deletion path.
- **Priority:** P1. **Status:** potentially applicable; gap identified; requires external
  professional review for sufficiency.
- **Counsel questions:** is neutral self-declaration enough for a general assistant that appeals
  to teenagers; do state age-assurance laws reach it.

## CM-07 EU AI Act and other AI-specific rules

- **Jurisdiction:** EU (Regulation (EU) 2024/1689, amended by Regulation (EU) 2026/1744); several
  US states; India (`R-IN`).
- **Applicability test:** a company offering a chatbot under its own name is a provider under the
  Commission's Article 50 guidelines, and may rely on the upstream model provider's marking but
  stays responsible for showing it works
  `[source: EUUK-13, https://digital-strategy.ec.europa.eu/en/library/guidelines-transparency-obligations-providers-and-deployers-ai-systems, ledger verified 2026-10-04]`
  (also `[code: docs/research/global-distribution-research-2026-10-05.md:944,1648]`). That
  document approves the content of a draft Communication (20 July 2026), and the ledger does not
  treat a draft as binding `[code: docs/research/global-distribution-research-2026-10-05.md:38-39,1126]`.
  Article 50 applies from 2026-08-02; the
  amending regulation gave systems already on the market until 2026-12-02 for Article 50(2)
  marking and added new Article 5 bans from that date; high-risk dates moved to 2027-12-02 and
  2028-08-02 `[source: EUUK-12, https://eur-lex.europa.eu/eli/reg/2026/1744/oj, ledger verified 2026-10-04]`.
  The new bans cover non-consensual intimate imagery and AI child sexual abuse material
  `[code: docs/research/global-distribution-research-2026-10-05.md:1750]`. The Commission's AI Act
  page (last updated 2026-11-27) confirms the timeline: the amending "AI Omnibus" entered into
  force on 2026-07-27; a ninth prohibition, on non-consensual sexually explicit content including
  nudification apps, applies from 2026-12-02; the transparency rules from August 2026; Annex III
  high-risk uses from 2027-12-02 and Annex I products from 2028-08-02
  `[source: https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai, opened 2026-12-05]`.
  That page does not mention the 2026-12-02 grace date for Article 50(2) marking, which rests on
  the ledger alone.
- **Product activities and data flows:** chat on every surface; image and video generation;
  agents acting on web pages and sending mail; shared conversations.
- **Requirements and current implementation:**
  - Telling people they are dealing with an AI (Article 50(1)): the web relies on the
    obviousness carve-out, recorded as an open position, `counselReviewed: false`
    `[code: apps/web/lib/compliance/ai-act.ts:11-28]`.
  - Machine-readable marking (Article 50(2)): images carry a provenance claim embedded in the file
    `[code: apps/web/app/api/media/image/lib/image-job-executor.ts:423]`,
    `[code: apps/web/lib/server/generated-media-provenance.ts:35-48]` and a response header
    `[code: apps/web/lib/compliance/ai-act.ts:80-86]`; generated text carries no mark on any
    surface, and neither does the speech of read aloud and voice mode, which is played and not
    stored `[code: apps/web/lib/compliance/ai-act.ts:48-56, apps/web/app/api/voice/speech/route.ts:251]`.
  - Deepfakes and published text (Article 50(4)): a deployer duty; the acceptable use policy tells
    users to label what they publish `[code: apps/web/app/acceptable-use/page.tsx:244-257]`.
  - New Article 5 bans: the acceptable use policy prohibits child sexual abuse material and
    non-consensual intimate imagery with no exceptions
    `[code: apps/web/app/acceptable-use/page.tsx:231]`; technical enforcement on the image and
    video paths was not traced in this review `[unknown]`.
  - AI literacy: no written record `[unknown]`.
- **Other AI rules, not assessed individually:** Colorado's AI Act for consequential decisions,
  California's companion-chatbot and AI-transparency statutes, Utah's disclosure rule, Texas's AI
  governance act, India's synthetic-content duties for intermediaries `[inferred: none opened]`.
- **Gaps:**
  - Text is unmarked although the marking deadline for systems on the market has passed; whether
    an exemption or upstream marking covers it is open.
  - The acceptable use policy says the AI-generated mark "is in the response, not in the file, so
    a file you download and post elsewhere carries no label from us"
    `[code: apps/web/app/acceptable-use/page.tsx:252-256]`, which contradicts the image path above
    and `ai-act.ts:38-47`. It is already recorded as DEF-0736, held for counsel wording
    in "[Legal] Counsel wording from the 2026-10-22 decisions" `[code: audit/decisions/founder-actions.md]`; with no counsel retained
    (D-2026-12-02-24), D-2026-12-02-23 has it corrected now, after a downloaded file is checked.
  - No classification memo against the prohibited practices, including the new bans, and the
    high-risk list.
- **Evidence needed:** a downloaded generated image and video inspected for the embedded claim; a
  trace of how the image and video paths refuse the newly banned content; a classification memo;
  a decision on text marking, with proof of any upstream marking relied on.
- **Priority:** P0. **Status:** potentially applicable; gap identified; requires external
  professional review.
- **Counsel questions:** under the final guidelines, is AGI the provider for the marking duty;
  does any Article 50(2) exemption cover generated text; if not, can AGI rely on an upstream text
  mark and show that it works; does the obviousness carve-out hold on every surface, including the
  Chrome extension and agents mailing for a user.

## CM-08 Consumer protection, subscriptions, auto-renewal and billing disclosures

- **Jurisdiction:** United States federal and states; EU and EEA; UK; India.
- **Applicability test:** selling paid plans and credits to consumers in each market `[inferred]`.
- **Product activities and data flows:** checkout through Stripe or the app stores, renewals,
  cancellation, refunds and withdrawals, credit expiry, price changes.
- **Requirements (summary):**
  - US: clear disclosure, express consent and simple cancellation for recurring charges under the
    Restore Online Shoppers' Confidence Act `[inferred]`. The FTC's negative-option
    ("click-to-cancel") rule was vacated by the Eighth Circuit on 2025-07-08, and the FTC keeps
    that Act among its tools
    `[source (secondary): https://www.gtlaw.com/en/insights/2025/7/eighth-circuit-vacates-ftcs-click-to-cancel-rule, opened 2026-12-04]`.
    California's Automatic Renewal Law, amended with effect from 2025-07-01, and similar state laws
    on consent, online cancellation, reminders and price-change notice `[inferred]`.
  - EU: 14-day withdrawal for digital services and content, lost only with express consent to
    immediate performance; a withdrawal function on online interfaces from 2026-06-19 under
    Directive (EU) 2023/2673 `[inferred]`.
  - UK: the subscription contracts chapter of the Digital Markets, Competition and Consumers Act 2024
    (Part 4, Chapter 2, with Schedules 22 and 23) comes into force on 2027-01-01, by commencement
    regulations made on 2026-12-15
    `[source: S.I. 2026/1365, regulation 2, https://www.legislation.gov.uk/uksi/2026/1365/made, opened 2026-12-26]`.
    The Consumer Subscription Contracts (Cancellation and Information) Regulations 2026, in force the same
    day, set the detail on cooling-off periods, reminder notices and refunds
    `[source: S.I. 2026/1275, https://www.legislation.gov.uk/uksi/2026/1275/made, opened 2026-12-26]`.
    This replaces the ledger's earlier reading (EUUK-47), which had only a press release. Whether and how
    it applies to AGI's plans is not assessed here.
  - India: e-commerce rules and dark-pattern guidelines `[inferred]`.
- **Current implementation:** Terms section 10 states auto-renewal, cancellation through billing
  settings and no automatic refund of the current period `[code: apps/web/app/terms/page.tsx:563-581]`;
  Stripe billing portal with an audit event `[code: apps/web/app/api/portal/route.ts:287,303]`; EU,
  EEA and UK 14-day withdrawal with a versioned consent statement stored on the payment
  `[code: apps/web/lib/billing/withdrawal-consent.ts:11-37]` and a signed-in request form
  `[code: apps/web/app/refund-policy/page.tsx:94-130]`; credit expiry and reminder from code
  constants `[code: apps/web/app/terms/page.tsx:597-611]`; a trial-ending reminder
  `[code: apps/web/lib/services/trial-reminder-service.ts:15]`.
- **Gaps:**
  - D-2026-12-02-21 decides price-change notice by email and in the product, effective only at
    renewal with a right to cancel first, the subscriber email built before any repricing, "and
    the Terms say so" `[code: docs/decisions/2026-12-02-founder-decisions.md:81-83]`. Terms section
    10 still gives 30 days' notice posted on `/pricing` and `/changelog`
    `[code: apps/web/app/terms/page.tsx:583-593]`. The Terms must not change first: README rule 3
    forbids promising emailed notice until a path reaches a set of customers
    `[code: docs/compliance/README.md:60-75]`, and the Terms say so publicly
    `[code: apps/web/app/terms/page.tsx:107-108]`. Order: build and exercise the subscriber sender
    (CM-12), then revise README rule 3, then the Terms.
  - No paid-plan renewal reminder found: a search for "renew" in `apps/web/lib/services` on
    2026-12-04 found billing state, store notifications and ledger replays, not a notice
    `[inferred]`.
- **Evidence needed:** a recorded Stripe test-mode run of subscribe, cancel, EU withdrawal and
  refund; a check that cancelling takes no more steps than subscribing; the UK
  chapter read against the checkout, renewal and cancellation steps.
- **Priority:** for the sender, rule 3 and Terms sequence, P0 if any repricing is planned at or
  before launch (whether one is is `[unknown]` here), otherwise P1 and in any case before any
  repricing; P1 for UK and reminder duties. **Status:** potentially applicable; gap identified.
- **Counsel questions:** does California law require a reminder for AGI's annual team plans; how
  does the UK chapter, in force from 2027-01-01, apply to the first UK sales and renewals; is the withdrawal form a compliant
  withdrawal function.

## CM-09 Accessibility: European Accessibility Act, ADA, WCAG

- **Jurisdiction:** EU (Directive (EU) 2019/882); United States (ADA Title III; Section 508 for
  federal buyers).
- **Applicability test:** the Directive covers "e-commerce services" provided to consumers after
  2025-06-28 (Article 2(2)(f)), defined as services provided at a distance through websites and
  mobile apps, by electronic means, at a consumer's request, with a view to concluding a consumer
  contract (Article 3(30)); "microenterprises providing services shall be exempt" from its
  accessibility requirements (Article 4(5))
  `[source: https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32019L0882, opened 2026-12-05]`.
  Paid-plan checkout fits that definition `[inferred]`; whether AGI is a microenterprise turns on
  headcount and turnover, which are `[unknown]` here. Courts apply ADA Title III to websites
  without a federal rule for private businesses, with WCAG 2.1 AA the usual benchmark
  `[inferred]`.
- **Product activities and data flows:** the web app, marketing site, checkout and the five
  other surfaces.
- **Requirements (summary):** perceivable, operable, understandable and robust interfaces; an
  accessibility statement; for federal sales, a conformance report.
- **Current implementation:** `/accessibility` aims at WCAG 2.1 AA and says no full audit and no
  VPAT exist `[code: apps/web/app/accessibility/page.tsx:23,82]`. Blocking CI gates run an axe
  audit at WCAG A and AA on the five public routes the scan lists, accessibility checks on web
  sign-in and sign-up, and an axe audit of the Desktop renderer's sign-in screen; each runs only
  when its path scope changes, and they were last seen passing in a CI run on `main` on 2026-12-05
  `[code: docs/compliance/accessibility.md:35-53]`. Evidence level: tested, for those routes only.
  The Desktop audit renders `apps/desktop/src`, not the hosted web app the public Desktop window
  shows, so it does not cover what Desktop users see `[code: docs/compliance/accessibility.md:28-30]`.
  One runtime record checks accessible descriptions on three signed-in settings fields
  `[runtime: test:apps/web/e2e/settings-model-accessibility.spec.ts, 2026-11-30, pass]`.
- **Gaps:** no automated audit of any signed-in web route, Mobile, the Chrome or VS Code
  extension or the CLI, and no recorded screen-reader, keyboard-only or zoom pass on any surface
  `[code: docs/compliance/accessibility.md:21-33]`; no conformance report; the statement is not
  checked against the Directive's annex.
- **Evidence needed:** a dated audit per surface, following the plan in
  [accessibility.md](accessibility.md); the headcount and turnover facts, held privately,
  that settle the microenterprise exemption.
- **Priority:** P1. **Status:** potentially applicable; gap identified.
- **Counsel questions:** does the exemption apply; which member state's enforcement matters first.

## CM-10 Copyright

- **Jurisdiction:** United States (17 U.S.C. 512); EU for text-and-data-mining opt-outs.
- **Applicability test:** hosting user uploads, shared pages and generated files `[inferred]`.
- **Product activities and data flows:** uploads, shared conversations and artifacts, generated
  media, the copyright notice form.
- **Requirements (summary):** for the safe harbour, a designated agent shown on the site and filed
  with the Copyright Office through its online system and kept current
  `[source: https://www.copyright.gov/dmca-directory/, opened 2026-12-04]`, and a repeat-infringer
  policy `[inferred]`.
- **Current implementation:** `/copyright` with notice, counter-notice and a record of both
  `[code: apps/web/app/copyright/page.tsx:73,207-208]`; `copyright_notices` kept on purpose
  `[code: docs/security/security.md, section 5.1]`; a model licences page generated from the registry
  `[code: apps/web/app/model-licenses/page.tsx:22-23]`.
- **Gaps:** the designated-agent filing is a founder action still to do, "[Legal] Register a DMCA
  designated agent", after which
  engineering adds the notice block (DEF-0680, DEF-2376)
  `[code: audit/decisions/founder-actions.md]`; repeat-infringer termination not traced in
  code; ownership of AI output and EU opt-outs rest mostly with model suppliers and were not
  assessed `[inferred]`.
- **Evidence needed:** the filing record; the termination path in code.
- **Priority:** P0. **Status:** gap identified.
- **Counsel questions:** is the repeat-infringer policy adequate as written.

## CM-11 Retention and deletion

- **Jurisdiction:** every regime above, plus app-store account-deletion rules (CM-13).
- **Applicability test:** follows from each regime.
- **Product activities and data flows:** see Retention under data flows.
- **Requirements (summary):** keep no longer than needed, state periods per category, erase on
  request, keep financial records as required.
- **Current implementation:** RETENTION_MATRIX.md rendered from code with a drift test
  `[code: docs/architecture/RETENTION_MATRIX.md:7-13]`; the deletion-graph guard and the legal hold
  in every destructive statement `[code: docs/security/security.md, sections 5.1 and 5.3]`.
- **Gaps:** the soft-delete purge is off by default
  `[code: apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:21-27]` while D-2026-12-02-16
  decides a 30-day purge in every store "after a recovery check"
  `[code: docs/decisions/2026-12-02-founder-decisions.md:70-71]`; turning it on is an open founder
  action, known flaw `WEB-RECENTLY-DELETED-PURGE-DISABLED-01`, in "[Privacy] Turn on the
  deleted-items purge in production" and the 2026-10-22 and 2026-11-11 decisions of "[Production
  env] Email sender and purge switch" `[code: audit/decisions/founder-actions.md]`;
  the production lever value is
  `[unknown]`; restored backups bring back erased rows until tombstones re-arm
  `[code: docs/security/security.md, section 5.4]`; the backup-object failure count is outside the
  completion predicate (global-distribution ERASURE-01).
- **Evidence needed:** the recovery check; the production lever value; a recorded erasure run.
- **Priority:** P0 for the purge lever. **Status:** gap identified.
- **Counsel questions:** the minimum period for financial records under Texas and federal law.

## CM-12 Marketing and email: CAN-SPAM, ePrivacy and PECR, CASL

- **Jurisdiction:** United States; EU and UK; Canada.
- **Applicability test:** sending commercial email `[inferred]`; no marketing mail is sent today.
- **Product activities and data flows:** the marketing-email consent, Resend as the only sender.
- **Requirements (summary):** US, no prior consent but identification, a postal address and an
  opt-out honoured within 10 business days
  `[source: USAM-C5, https://www.govinfo.gov/content/pkg/USCODE-2024-title15/html/USCODE-2024-title15-chap103-sec7704.htm, ledger verified 2026-10-04]`;
  EU and UK, prior consent or the soft opt-in for customers `[inferred]`; Canada, consent with
  proof `[inferred]`.
- **Current implementation:** unticked marketing choice, consent record and account withdrawal
  (global-distribution E03, E04); an unsubscribe route that confirms before writing and accepts a
  one-click post `[code: apps/web/app/api/email/unsubscribe/route.test.ts:49,85]`; all product mail
  is transactional and one address at a time `[code: apps/web/app/subprocessors/page.tsx:163]`.
- **Gaps:** no marketing sender, so footer, address and opt-out are untested; the D-2026-12-02-21
  price-change mail needs a sender that reaches every subscriber; `pnpm notify:affected` mails a list
  for a security incident only `[code: docs/runbooks/personal-data-breach.md, section 5]`.
- **Evidence needed:** a test send with opt-out honoured end to end before the first campaign.
- **Priority:** P1, and before any repricing, for the subscriber notice sender; P2 for marketing.
  **Status:** potentially applicable; gap identified.
- **Counsel questions:** does the soft opt-in cover product news for paying customers in the UK.

## CM-13 App-store policies and app-store laws

- **Jurisdiction:** Apple App Store and Google Play worldwide; Chrome Web Store, Visual Studio
  Code Marketplace and Microsoft Store; Texas, Utah and Louisiana laws.
- **Applicability test:** distributing the mobile app through either mobile store, the Chrome
  extension `[code: apps/extension/manifest.json]` and the VS Code extension
  `[code: apps/extension-vscode/package.json]` through theirs.
- **Product activities and data flows:** the mobile data flows in the store files; the Chrome
  extension's flows as its listing document declares them (page text, form contents, screenshots
  and network metadata on approved sites, opt-in history search); the VS Code extension's opt-in
  usage events.
- **Requirements (summary):** Apple App Store and Google Play: in-app account deletion, privacy
  labels and data safety matching real flows, in-app purchase rules, reporting of generated
  content, an accurate age rating `[inferred: neither store's current policy opened]`. Texas
  SB 2420 places duties on developers of apps distributed through a mobile app store, effective
  2026-01-01, with good-faith reliance on store data a defence
  `[source: USAM-S10, https://capitol.texas.gov/tlodocs/89R/billtext/html/SB02420F.htm, ledger verified 2026-10-04]`;
  it is enforceable after the Fifth Circuit stayed the preliminary injunction on 2026-06-04 and
  the Supreme Court denied vacatur on 2026-07-06, with the merits appeal undecided
  `[source: USAM-S11, https://www.supremecourt.gov/orders/courtorders/070626zr1_dc8f.pdf and https://www.supremecourt.gov/docket/docketfiles/html/public/25a1390.html, ledger verified 2026-10-04]`.
  Utah and Louisiana have similar laws; their dates conflict between lanes and are not to be relied
  on until the statutes are read `[code: docs/research/global-distribution-research-2026-10-05.md:2788]`.
  - Chrome Web Store: a narrow single purpose; the narrowest permissions that implement each
    feature; full functionality discernible from the submitted code, with remote logic only
    through documented APIs such as the Debugger API; an accurate privacy policy and, before
    installation, prominent disclosure and consent for the data handled; 2-Step Verification on the
    developer account
    `[source: https://developer.chrome.com/docs/webstore/program-policies/policies, opened 2026-12-05]`.
    Limited Use: data only for the single purpose, transfers only as needed for it, no
    advertising, data-broker or lending use, and a public statement of adherence
    `[source: https://developer.chrome.com/docs/webstore/program-policies/limited-use, opened 2026-12-05]`.
  - VS Code Marketplace: telemetry must not be sent when `isTelemetryEnabled` is false, even if the
    extension's own setting is on; an extension's own telemetry setting should carry the
    `telemetry` and `usesOnlineServices` tags
    `[source: https://code.visualstudio.com/api/extension-guides/telemetry, opened 2026-12-05]`.
    The Marketplace Publisher Agreement and the Open VSX publisher terms were not opened
    `[unknown]`.
- **Current implementation:**
  - Mobile: data-safety file with a deletion URL and endpoint
    `[code: apps/mobile/store-listing/android/data-safety.json:3-4]`; iOS manifest with no tracking
    `[code: apps/mobile/store-listing/ios/PrivacyInfo.xcprivacy:36]`; per-feature justification in
    `audit/registers/mobile-store-feature-justification.md`.
  - Chrome Web Store: a listing source of truth with the single purpose, one justification per
    permission and host, the remote-code answer, the data-use ticks, the three certifications and
    the privacy policy address `[code: apps/extension/docs/chrome-web-store-listing.md:15-28,180-311]`;
    a manifest test freezes the permission list so a new permission fails the build until it is
    justified `[code: apps/extension/docs/chrome-web-store-listing.md:7-9]`, last recorded passing
    `[code: audit/ledger/verification-records.jsonl:33]`; the privacy policy states adherence to the
    User Data Policy and Limited Use `[code: apps/web/app/privacy/page.tsx:307-324]`. On install the
    extension opens a welcome page `[code: apps/extension/src/background.ts:7718-7724]` that lists
    each data-handling disclosure in an expandable section
    `[code: apps/extension/src/features/onboarding/welcome-page.ts:188-189]`; pressing its
    primary start button records the acknowledgement, with a version derived from the disclosure
    text, and opens the side panel
    `[code: apps/extension/src/features/onboarding/welcome-page.ts:91-102]`,
    `[code: apps/extension/src/welcome.ts:27]`, `[code: apps/extension/src/features/side-panel/onboarding.ts:13-25,57-65]`;
    until the current version is acknowledged the side panel shows a prompt to review it
    `[code: apps/extension/src/features/side-panel/onboarding.ts:108-111]`. A test asserts that the
    source wires both `[code: apps/extension/__tests__/extension-privacy-disclosure.test.ts:277-284]`;
    it reads source text, so this is code level, not seen working. Four reversible listing and
    disclosure calls await the founder in "[Chrome extension] Confirm the 2026-11-12 store-policy
    calls before the first submission"
    `[code: audit/decisions/founder-actions.md]`.
  - VS Code Marketplace: the usage-events setting is off by default and tagged as the guide asks
    `[code: apps/extension-vscode/package.json:1322-1330]`, and events are sent only when both it
    and `vscode.env.isTelemetryEnabled` are on
    `[code: apps/extension-vscode/src/features/analytics/productAnalytics.ts:37]`; the listing is
    marked preview and free `[code: apps/extension-vscode/package.json:22-23]`.
- **Gaps:**
  - The data-safety note says some Free providers' terms allow training
    `[code: apps/mobile/store-listing/android/data-safety.json:7]`, while global-distribution E06
    records every Free primary route as not training since 2026-11-27 with retries varying by
    route; recheck before submission.
  - Chrome: the content script matches every http and https page, which produces the "read and
    change all your data on all websites" install warning
    `[code: apps/extension/manifest.json:43-51]`, `[code: apps/extension/docs/chrome-web-store-listing.md:220]`;
    with `debugger` and `cookies` also declared `[code: apps/extension/manifest.json:10-24]`, review
    against the narrowest-permission rule is the likeliest rejection point `[inferred]`. The
    acknowledgement does not gate page reads: on 2026-12-05 a search of `apps/extension/src` found
    the acknowledgement keys read only by the side-panel prompt
    (`apps/extension/src/features/side-panel/onboarding.ts`,
    `apps/extension/src/features/side-panel/onboardingPrompt.ts`). Whether any page content is
    read before the user approves a site was not traced `[unknown]`. The disclosure sits in
    expandable sections, not on the page face, so whether it is "prominent" under the store rule is
    a reading for the store review `[inferred]`. The store release environment is an open
    founder action, "[Release] GitHub environments and variables the release workflows read"
    `[code: audit/decisions/founder-actions.md]`.
  - VS Code: the extension ships no `telemetry.json`, which the guide makes optional (none found
    under `apps/extension-vscode` on 2026-12-05).
  - Microsoft Store: not assessed.
- **Evidence needed:** the merits outcome of the Texas appeal; a label reconciliation against
  the shipped build; a runtime record of the Chrome extension's first-run disclosure and per-site
  approval before the first page read; the first store review outcome for each extension.
- **Priority:** P0 before each store release. **Status:** potentially applicable; gap identified;
  requires external professional review for the Texas Act; not assessed for the Microsoft Store.
- **Counsel questions:** what the Texas Act requires of a developer whose app is 18 and over.

## CM-14 Enterprise contractual obligations

- **Jurisdiction:** contract; GDPR Article 28 and the CCPA service-provider terms where incorporated.
- **Applicability test:** the first enterprise or team contract.
- **Product activities and data flows:** workspaces, SSO and directory sync, audit export, legal hold.
- **Requirements (summary):** a DPA, a subprocessor list with change notice, security commitments
  that match the code, an SLA, and answers to security questionnaires.
- **Current implementation:** `/dpa` with role allocation per trust boundary and an annex for
  India `[code: apps/web/app/dpa/page.tsx:36,76-80]`; `/subprocessors`, every change to which needs
  a dated changelog entry enforced by `scripts/check-policy-versions.mjs`
  `[code: docs/compliance/README.md:129-146]`; `/sla` gives support response commitments and
  states its uptime and credit figures as targets Cloud is "building toward in public alpha"
  `[code: apps/web/app/sla/page.tsx:23-24]`; the MSA and order form are drafts not reviewed by
  counsel `[code: docs/compliance/enterprise-msa-draft.md:3]`; a SOC 2 control catalogue that is
  not a report `[code: docs/compliance/soc2-controls.json:2]`.
- **Gaps:** no SOC 2 report, ISO certificate or penetration test; direct notice of a
  subprocessor change to customers, and when an objection window starts, is open
  `[code: audit/decisions/open-questions.md:68]`; no uptime commitment yet; HIPAA excluded.
- **Evidence needed:** counsel-reviewed MSA; a direct-notice mechanism for subprocessor changes.
- **Priority:** P2 until the first contract. **Status:** gap identified; requires external
  professional review before any contract is signed.
- **Counsel questions:** is the DPA's controller and processor split right for each trust boundary.

## CM-15 Breach notification

- **Jurisdiction:** EU and UK; India; every US state, Texas included.
- **Applicability test:** a personal data breach affecting people in those places.
- **Product activities and data flows:** every Cloud store.
- **Requirements (summary):** 72 hours to the EU or UK authority; intimation to India's Board and
  to affected people; state deadlines and attorney-general notices.
- **Current implementation:** a written procedure `docs/runbooks/personal-data-breach.md`, with a
  drill section `[code: docs/runbooks/personal-data-breach.md:321-351]`.
- **Gaps:** the notice path has not been drilled and nothing notifies a set of affected users
  `[code: docs/runbooks/personal-data-breach.md:233-238]`; the drill with recipients the founder
  controls is an open founder action (audit row TC07) in "[Production env] Email sender and purge
  switch" `[code: audit/decisions/founder-actions.md]`.
- **Evidence needed:** a completed, logged drill.
- **Priority:** P1. **Status:** gap identified.
- **Counsel questions:** which state deadlines are shortest for the likely user base.

## Founder decisions this matrix needs

The founder's open actions already hold most of what this matrix raises; they are not repeated
here. See [founder-actions.md](../../audit/decisions/founder-actions.md):

- EU and UK representatives, Article 27 (CM-02, CM-03): the "[Production env] Email sender and
  purge switch" entry records that the owner opened EEA sign-up on 2026-10-07 with no
  representative, and "[Legal] Counsel questions from the public website audit" asks whether
  Article 27 applies (TC06) `[code: audit/decisions/founder-actions.md]`;
  global-distribution DIST-02 and REP-01 hold the same. With no counsel retained, what is left is
  a business choice for launch: keep sign-up open and accept the risk in writing, pay for a
  representative service, or close sign-up there until one exists.
- DMCA designated agent: "[Legal] Register a DMCA designated agent", DEF-0680 and DEF-2376 (CM-10).
- India Grievance Officer: "[Legal] Counsel review and grievance facts (DPDP)" (CM-01).
- The soft-delete purge after a recovery check: "[Privacy] Turn on the deleted-items purge in
  production", `WEB-RECENTLY-DELETED-PURGE-DISABLED-01` (CM-11).
- The breach-notice drill: TC07 in the "[Production env] Email sender and purge switch" entry
  (CM-15).

One decision no entry holds: D-2026-12-02-24 retains no counsel, while those entries and every
"requires external professional review" status above still route questions to counsel. The
founder either accepts each such question as answered by the leaders' published practice, with
the risk in writing, or engages counsel for a named subset. Business preference and cost.

Two more that no entry holds, each a business fact or preference only the founder has:

- **Company facts, kept in the private archive, not here:** headcount, annual turnover and
  whether AGI is a small business under the US Small Business Administration test. They settle
  the Texas Act (CM-05), the California thresholds (CM-05) and the European Accessibility Act
  microenterprise exemption (CM-09).
- **Repricing at or before launch:** yes or no. Yes makes the subscriber-notice sender, README
  rule 3 and Terms section 10 sequence P0 (CM-08, CM-12).
