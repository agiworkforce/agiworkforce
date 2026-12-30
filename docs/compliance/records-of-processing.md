# Records of processing

Status: Draft. Not reviewed by counsel
Owner: Legal/compliance
Last updated: 2026-12-29

What we do with personal data, one row per purpose: whose data, which data, where it is stored, who else
receives it, how long it stays and how it is protected. Read it to answer a customer's or an authority's
question, before you add a feature that collects something new, and when you review a vendor.

This is an internal working record. It is not legal advice, no lawyer has read it, and it does not say that
any law applies or is met. European law asks many organisations for a record of this kind (Article 30 of
[Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng); the page could not be opened
again on 2026-12-26, so check its list against this file). Whether we must keep one, and whether this one is
enough, is a question for the founder or a lawyer. What each law asks of us is tracked in
[`compliance-matrix.md`](compliance-matrix.md), rows CM-01 to CM-05.

## What this record does not own

| Question                                     | Owner                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| What we tell people                          | `apps/web/app/privacy/page.tsx`, and `apps/web/app/privacy/india/page.tsx` for people in India         |
| Each outside company, what it gets and where | [`vendor-register.md`](vendor-register.md)                                                             |
| How long each store keeps data               | [`docs/architecture/RETENTION_MATRIX.md`](../architecture/RETENTION_MATRIX.md), rendered from the code |
| How data is protected                        | [`docs/security/security.md`](../security/security.md), and Annex II of `apps/web/app/dpa/page.tsx`    |
| Which data may cross between modes           | [`docs/architecture/trust-boundaries.md`](../architecture/trust-boundaries.md)                         |
| What to do when data gets out                | [`docs/runbooks/personal-data-breach.md`](../runbooks/personal-data-breach.md)                         |

## Who is responsible

- **Company:** `LEGAL_ENTITY`, `NOTICE_ADDRESS` and `CONTACT_EMAIL` in `apps/web/lib/legal-constants.ts`.
- **Representative in the European Union:** none appointed (`apps/web/app/legal/eu-representative/page.tsx`).
- **Data protection officer:** none named in the repository.
- **Grievance officer for India:** the role exists, no person is named (`GRIEVANCE_OFFICER_DESIGNATE`).

The published data processing addendum, section 03, gives our role in each mode. This table repeats its
statement and adds nothing:

| Mode     | Role the addendum states                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Local    | None. The conversation stays on the person's device, and we process no personal data                                                 |
| Your key | Not a processor of the prompt, which goes straight to the person's own provider. Processor of the account and settings data we store |
| Cloud    | Processor for the customer's content. The model providers and other vendors are our subprocessors                                    |
| Any      | Independent controller for account administration, billing records, security and audit logs, and service telemetry                   |

## Two versions of the privacy page

The live site printed the privacy page of 2026-12-21 when it was last read, on 2026-12-25. `main` holds the
version of 2026-12-25. It describes our own server, which does not run yet, and is recorded as not to be
published before the move (`docs/compliance/policy-versions.json`, `documents.privacy`). The same record says that
the product improvement engine must not be switched on before this version is live.

This record takes purposes and bases from the version on `main`. Where data is stored, the tables below say
what is true **today**: the database is at Neon and the app and its logs are at Vercel. After the move
(D-2026-12-25-02) both are on our own machine in the United States, and encrypted backups go to Cloudflare.

## Kinds of people

| Name used below | Who                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Account holders | Adults with an account. The minimum age is `ACCOUNT_MINIMUM_AGE` in `packages/contracts/types`                                            |
| Members         | People in a workspace, including those a company adds through its directory                                                               |
| Visitors        | People who use the website, or chat where it is offered without an account                                                                |
| Other people    | People whose data an account holder types, uploads or lets a connector fetch. They have no account, and the product does not contact them |
| Contacts        | People who write to us, report something, or ask to be told about Enterprise or a launch                                                  |

## Kinds of data

Each store carries one of five classes, set in `apps/web/lib/services/deletion-manifest.ts`:
`customer_content`, `derived_content`, `operational_record`, `audit_trail` and `telemetry`. The class of every
store is in the retention matrix.

We do not ask for sensitive data such as health, religion or identity numbers (`/privacy`, section 07). It can
still arrive inside a chat, a file, a page the Chrome extension reads, or a connected app. Treat all
`customer_content` as if it could hold such data.

## Purposes with a published basis

The basis column copies `BASIS_LEDGER` in `apps/web/app/privacy/page.tsx`. We add no opinion to it. All of
these belong to **Cloud** and the website. Recipients are named by their row in the vendor register.

| Purpose                              | People                                   | Data                                                                                                                                                                  | Stored in                                                                                                                                                                     | Who else receives it                                                                                                                                                                                                                                                                                       | Published basis                                                                |
| ------------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Creating and running an account      | Account holders, members                 | Email, account id, sign-in data, settings, profile fields a person adds, the outcome of the age check (never the age)                                                 | `profiles`, `user_settings`, `account_sessions` and related stores; the identity provider                                                                                     | Clerk; the database host                                                                                                                                                                                                                                                                                   | Performance of a contract                                                      |
| Running the assistant                | Account holders, other people            | Chats, files, projects, memories, schedules, tool calls and their results; what a person says, asks, selects or lets Quick Write read                                 | `web_conversations`, `web_messages`, `media_assets`, `user_memories`, `scheduled_tasks` and others; files in Cloudflare R2. Quick Write content is not stored, only its usage | The provider that serves the model; for titles, follow-up questions, memory and summaries sometimes another one (OpenAI or Anthropic), and for the search index Google, directly or through Vercel AI Gateway; search, sandbox and place services when used; connected apps; Cloudflare; the database host | Performance of a contract                                                      |
| Taking payment                       | Account holders, members                 | Payment customer id, plan, invoice data, usage and credits. Card details go to Stripe, or to Apple or Google for a purchase in a phone app                            | `subscriptions`, `credit_transactions`, `usage_events`, `organization_usage_ledger` and others                                                                                | Stripe; Google for an Android purchase                                                                                                                                                                                                                                                                     | Performance of a contract, and legal obligation for tax and accounting records |
| Answering people                     | Account holders, contacts                | Support conversations, feedback with an optional log and screenshot, content reports                                                                                  | `support_handoff_sessions`, `support_tickets`, `support_cases`, `feedback`, `content_reports`                                                                                 | The model provider of the support assistant; Resend for notices                                                                                                                                                                                                                                            | Performance of a contract for customers; legitimate interests for others       |
| Keeping the service safe and running | Everybody who sends a request            | Server logs, error reports, security log, request limits, account status; on Free, a hash of the network with its use of the day, deleted two days after its last use | `security_audit_logs`, the key-value store, the host's logs                                                                                                                   | The host; the key-value vendor today; Sentry when configured                                                                                                                                                                                                                                               | Legitimate interests                                                           |
| Preventing referral abuse            | Account holders                          | A hash of the sign-up network, comparison of devices, card fingerprint and email form                                                                                 | `referrals`, `referral_codes`                                                                                                                                                 | Stripe, which is asked for the fingerprint                                                                                                                                                                                                                                                                 | Legitimate interests                                                           |
| Knowing which builds are downloaded  | Visitors                                 | A hash of the network address, browser, referring page, rough country; the page adds the full address in server logs                                                  | `release_downloads`, the host's logs                                                                                                                                          | The host                                                                                                                                                                                                                                                                                                   | Legitimate interests                                                           |
| Crash reports from a browser         | Account holders who consent              | Errors after cleaning, with a stable user id                                                                                                                          | Not in our database                                                                                                                                                           | Sentry when configured                                                                                                                                                                                                                                                                                     | Consent                                                                        |
| Product analytics                    | Visitors and account holders who consent | Page views; product events with labels from fixed lists, device kind and system family. Never message text                                                            | `product_analytics_events`                                                                                                                                                    | Google Analytics for page views; nobody for the events                                                                                                                                                                                                                                                     | Consent                                                                        |
| Releasing features in stages         | Everybody who sends a request            | Device kind and system family, read from the request                                                                                                                  | Not stored                                                                                                                                                                    | Nobody                                                                                                                                                                                                                                                                                                     | Legitimate interests                                                           |
| Telling people when something opens  | Contacts                                 | Email address                                                                                                                                                         | `cloud_managed_waitlist`, `cloud_waitlist`, `waitlist`, `consent_records`                                                                                                     | The database host; Resend for the notice that paid upgrades are open                                                                                                                                                                                                                                       | Consent                                                                        |
| Marketing email                      | Account holders who consent              | Account email, the decision and the notice version                                                                                                                    | `consent_records`, `email_preferences`                                                                                                                                        | Nobody yet: the page says no marketing email is sent                                                                                                                                                                                                                                                       | Consent                                                                        |
| Complying with the law               | Whoever a valid request names            | What the request compels, cut to the minimum                                                                                                                          | Depends on the request                                                                                                                                                        | The authority                                                                                                                                                                                                                                                                                              | Legal obligation                                                               |

## Activities whose basis the page does not state

These exist in the code. The privacy page mentions most of them and gives them no row in its basis table.
"Not stated" is a finding for the legal owner, not a judgement.

| Activity                                | People                        | Data                                                                                                                                                                            | Stored in                                                                  | Who else receives it                                                                                  | Published basis                                                                                                                                 |
| --------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Adding members from a company directory | Members                       | Name, email, directory id sent by the employer                                                                                                                                  | `scim_provisioned_users`, `scim_groups`, `directory_sync_events`           | The database host                                                                                     | Not stated. The page says it is done on the organisation's instruction                                                                          |
| Sorting reports into product problems   | Account holders, contacts     | Text of feedback or of a case about a fault, without known secrets; app, version, device, page, last errors                                                                     | `improvement_reports`, `improvement_issues`, in the model's own words      | An Anthropic model, once the engine is on. It is on `main`, not deployed, and switched off            | Not stated on its own. Section 01 describes it, with answering people and fixing what they reported as the reason                               |
| Data about other people inside content  | Other people                  | Whatever an account holder brings in                                                                                                                                            | With the chat, file or run it arrived in                                   | As for running the assistant                                                                          | Not in the table. Section 01 says we hold it for the account holder, on our contract with them                                                  |
| Connecting an outside app               | Account holders, other people | Access tokens, the account's email as a label, a log of calls without their content. For GitHub, on `main`, also the user id and login of the GitHub account that made the link | `connector_oauth_grants`, `connector_call_events`, `github_installations`  | The connected app                                                                                     | Not stated. Google data has its own section on the page                                                                                         |
| Notices by mail and push                | Account holders, members      | Address or device token, title and text of the notice                                                                                                                           | `notifications`, `mobile_devices`, `web_push_subscriptions`                | Resend; Expo, then Apple or Google; the browser's push service                                        | Not stated                                                                                                                                      |
| Voice                                   | Account holders               | Sound while dictating, in Voice Mode, or in Quick Write when the Mac does not recognize it itself. We store the text, not the sound, and neither for Quick Write                | `voice_sessions`, and the chat                                             | OpenAI                                                                                                | Not stated on its own                                                                                                                           |
| Requests about personal data            | Everybody                     | The request, a contact address, the answer                                                                                                                                      | `data_rights_requests`                                                     | Resend, for the message to us                                                                         | Not stated                                                                                                                                      |
| Copyright and impersonation notices     | Contacts, the account named   | Name, email address and organisation of the person who reports, a description and statement, three confirmations                                                                | `copyright_notices`                                                        | Resend, for the message to us                                                                         | Not stated                                                                                                                                      |
| Remembering that an account was erased  | Former account holders        | The internal number and the day, without name or content                                                                                                                        | `erasure_tombstones`; after the move also a keyed hash beside the backups  | Cloudflare, after the move, for the hash                                                              | Not stated. The page explains why it is kept                                                                                                    |
| Staff access to a workspace             | Members, other people         | What the grant allows, its ticket and reason, and a record of each read. When a member's consent is the purpose, also that member's account id                                  | `support_access_grants`, `support_access_events`                           | Nobody                                                                                                | Not stated. The page describes the grant                                                                                                        |
| Backups                                 | Everybody in the database     | A copy of the whole database. Where a backup bucket is set up, also a copy of stored files, deleted with the file                                                               | Neon's own history today; encrypted copies in Cloudflare R2 after the move | Neon today; Cloudflare after the move                                                                 | Not stated                                                                                                                                      |
| Advertising trial                       | Account holders               | Which answer could carry a sponsored card, and what was shown or hidden                                                                                                         | `ad_turn_facts`, `ad_decisions`, `ad_events`, `ad_preferences`             | Nobody outside: the only source is our own catalogue. The topic check uses the provider that answered | Not stated. The page says we run no advertising. The feature is switched off ([`docs/specs/ads-pilot/README.md`](../specs/ads-pilot/README.md)) |

## How long data stays

The retention matrix is the answer for each store, and `/privacy`, section 05, is what we have promised. Seven
facts to know before you quote either:

- "No maximum" in the matrix means that no age limit applies. The row goes with what the "erased with" column
  names. Where that column says `none`, the row can outlive the account and the workspace; read the last column.
- Deleted chats, messages and artifacts leave after the published period only while
  `SOFT_DELETED_RESOURCE_PURGE_ENABLED` is on. It is off by default, and the setting in production was not read
  for this record (`WEB-RECENTLY-DELETED-PURGE-DISABLED-01`). A deleted project keeps its row, because phones
  and the CLI learn of the deletion from it. On `main` another job, which has no switch, clears its text after the
  same period (`clearDeletedProjects`).
- On `main`, a project or agent shared with a workspace outlives the account of the person who made it. Before
  the account is erased it moves to an owner, an administrator or the member who joined first, and a personal
  project that was shared joins that workspace (`apps/web/lib/server/shared-content-handover.ts`, migration 0493).
  It is erased with the account only when nobody else is active there.
- Some records outlive the account on purpose. The page lists them under "What deliberately survives", and the
  matrix marks them `none` in the "erased with" column. The trail of staff access (`support_access_events`) is
  one of them. It has no maximum age and outlives the workspace too, because a trigger refuses to change or
  delete a row. Where a request rests on a member's consent, that member's account id stays in it as evidence of
  whose consent it was, beside the ticket's id and the reason the operator wrote. The grant itself
  (`support_access_grants`) goes with the workspace.
- A product problem (`improvement_issues`) outlives the report it came from. It is written to hold no personal
  details and is cleared of contact details (`cleanText`). The page says so in section 01. The report's own row
  (`improvement_reports`) goes with the feedback or the case, where the person's own words stay.
- On `main`, feedback that has not reached us waits in the browser it was written in, for its author only. After
  14 days its text is removed the next time the app is opened there (`agi.feedback-report` on `/cookies`).
- The list of what a person dictated and asked for with Quick Write is on their Mac, encrypted, at most 500
  entries (`apps/desktop/electron/quickWrite/history.ts`). We do not hold it, so the matrix has no row for it,
  and no account deletion, export or legal hold on our side reaches it. Each AGI account has its own list on
  that Mac, and the app opens only the signed-in account's. The feature is not released.
- A legal hold stops deletion ([`legal-hold-and-ediscovery.md`](legal-hold-and-ediscovery.md)).

`release_downloads` has no row in the matrix, because it names no account. Its rows are deleted after 90 days by
`cleanup_old_download_records`, which `/api/cron/purge-security-audit-logs` calls every night
(`apps/web/lib/server/release-download-retention.ts`).

## Transfers to other countries

The page says that the primary database and sign-in service are in the United States, that we offer no
European or British data residency, and that we rely on the Standard Contractual Clauses set out in section 06
of the addendum (`/privacy`, section 08). The region of each recipient is in the vendor register. Some are
"Global edge", and one model provider processes in Singapore.

Whether contracts with those clauses exist with each recipient is **unknown** here. It is row 15 of
[`server-operator-checklist.md`](server-operator-checklist.md).

## How data is protected

Do not copy measures into this file. The parts to cite are:

- access to rows, encryption keys and retention: [`docs/security/security.md`](../security/security.md),
  sections 1, 3 and 5;
- every secret and what is encrypted where: `docs/security/secrets-and-encryption.md`;
- threats and what remains: `docs/security/threat-model.md`;
- each published measure with its limit: Annex II of the addendum;
- staff access: [`docs/runbooks/break-glass-production-access.md`](../runbooks/break-glass-production-access.md);
- what our own machine still lacks: [`server-operator-checklist.md`](server-operator-checklist.md).

## Keeping this record true

Change this file in the same pull request when you:

1. collect a new kind of data, or use existing data for a new purpose;
2. add, replace or remove a recipient (the steps are in the vendor register);
3. add a store that names a person. `pnpm check:retention-graph` fails until its deletion is decided;
4. change the privacy page's basis table, which this file copies.

Two checks watch the neighbours, none watches this file: `apps/web/app/__tests__/legal-policy-set.test.ts` for
the published pages and `apps/web/lib/services/__tests__/deletion-manifest.test.ts` for the matrix. Read this record once
a year together with the vendor review, and on the day of the move to our own machine.

## Open points for the legal owner

1. Should each activity marked "not stated" get a published basis, or be covered by an existing row?
2. Is a data protection impact assessment needed? None is in the repository (`compliance-matrix.md`, CM-02).
3. Who signs this record, and where is the signed copy kept?
4. The advertising trial is switched off and the page says we run no advertising. The page must change before
   the trial is switched on.
