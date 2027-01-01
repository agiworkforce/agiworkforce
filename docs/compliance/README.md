# docs/compliance

Status: Current
Owner: Legal/compliance
Last updated: 2027-01-01

Verified platform and legal obligations: Apple, Google Play, Microsoft, Chrome
Web Store, VS Code Marketplace, privacy regimes, and regional requirements.
Every claim carries the date it was verified and a link to the authoritative
source. An undated policy claim is not usable.

Nothing in this folder is legal advice. No counsel is retained (D-2026-12-02-24
in `docs/decisions/2026-12-02-founder-decisions.md`), so no document here has had
a lawyer's review, whatever its status says. "Current" means that it matches the
product, not that it is legally approved.

## Documents In This Folder

Start with the vendor register and the records of processing if you need to know
what we do with people's data. Start with the rules below if you change a page.

| Document                                                                   | What it answers                                                       | Legal status                                                                    |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [`vendor-register.md`](vendor-register.md)                                 | Which outside companies we use, what each receives, how to change one | Internal inventory                                                              |
| [`records-of-processing.md`](records-of-processing.md)                     | Which personal data we process, why, where and for how long           | Draft, not reviewed by counsel                                                  |
| [`compliance-matrix.md`](compliance-matrix.md)                             | Which laws may apply, what is built, what is missing                  | Draft working matrix, not reviewed by counsel                                   |
| [`global-distribution.md`](global-distribution.md)                         | Rules per region and the country gate                                 | Draft, not approved for publication                                             |
| [`server-operator-checklist.md`](server-operator-checklist.md)             | What must be in place before our own machine holds customers' data    | Internal checklist for a move that has not happened                             |
| [`connector-oauth-verification.md`](connector-oauth-verification.md)       | The text for Google's and Microsoft's verification of our connectors  | Draft, not submitted                                                            |
| [`accessibility.md`](accessibility.md)                                     | How accessible each surface is, with evidence                         | Internal plan, no conformance claimed                                           |
| [`enterprise-msa-draft.md`](enterprise-msa-draft.md)                       | A master agreement for large customers                                | Draft. Do not send to a customer                                                |
| [`enterprise-order-form-template.md`](enterprise-order-form-template.md)   | The order form, field by field                                        | Draft. Do not send to a customer                                                |
| [`enterprise-commercial-terms.md`](enterprise-commercial-terms.md)         | Contract shapes, and the code that enforces each term                 | Internal reference                                                              |
| [`enterprise-procurement-standard.md`](enterprise-procurement-standard.md) | How a purchase runs, and the security pack                            | Internal reference                                                              |
| [`enterprise-operations.md`](enterprise-operations.md)                     | How a company is set up, run and supported                            | Internal reference                                                              |
| [`directory-sync.md`](directory-sync.md)                                   | Adding and removing members from a company directory                  | Internal reference                                                              |
| [`siem-event-schema.md`](siem-event-schema.md)                             | The audit events a customer's security system receives                | Technical contract                                                              |
| [`legal-hold-and-ediscovery.md`](legal-hold-and-ediscovery.md)             | What a legal hold keeps and what an export contains                   | Internal reference; steps in `docs/runbooks/legal-hold.md`                      |
| [`guardian-third-party-licensing.md`](guardian-third-party-licensing.md)   | Licences of the tools around Guardian                                 | Internal inventory                                                              |
| `policy-versions.json`                                                     | Every dated version of every public policy                            | Register, checked by `pnpm check:policy-versions`                               |
| `trust-claims.json`                                                        | Each public trust statement and its proof                             | Register, checked by `pnpm check:trust-claims`                                  |
| `soc2-controls.json`                                                       | Our controls, and which of them really run                            | Register, checked by `pnpm check:soc2-controls`. Not a report, no certification |

## Where The Published Policies Live

The customer-facing legal set is **code, not markdown**. Every policy is a
Next.js app-router page under `apps/web/app/`, and `/legal` is the index a
procurement or security reviewer starts from.

| Document                  | Route                        | Source                                            |
| ------------------------- | ---------------------------- | ------------------------------------------------- |
| Legal index               | `/legal`                     | `apps/web/app/legal/page.tsx`                     |
| Terms of service          | `/terms`                     | `apps/web/app/terms/page.tsx`                     |
| Acceptable use policy     | `/acceptable-use`            | `apps/web/app/acceptable-use/page.tsx`            |
| Privacy policy            | `/privacy`                   | `apps/web/app/privacy/page.tsx`                   |
| India privacy notice      | `/privacy/india`             | `apps/web/app/privacy/india/page.tsx`             |
| Data rights requests      | `/privacy/requests`          | `apps/web/app/privacy/requests/page.tsx`          |
| Data use                  | `/data-use`                  | `apps/web/app/data-use/page.tsx`                  |
| Data processing addendum  | `/dpa`                       | `apps/web/app/dpa/page.tsx`                       |
| Subprocessors (Annex III) | `/subprocessors`             | `apps/web/app/subprocessors/page.tsx`             |
| Cookie policy             | `/cookies`                   | `apps/web/app/cookies/page.tsx`                   |
| Security + disclosure     | `/security`                  | `apps/web/app/security/page.tsx`                  |
| Trust                     | `/trust`                     | `apps/web/app/trust/page.tsx`                     |
| `security.txt`            | `/.well-known/security.txt`  | `apps/web/app/.well-known/security.txt/route.ts`  |
| SLA                       | `/sla`                       | `apps/web/app/sla/page.tsx`                       |
| Refunds                   | `/refund-policy`             | `apps/web/app/refund-policy/page.tsx`             |
| Referral program terms    | `/referral-terms`            | `apps/web/app/referral-terms/page.tsx`            |
| Accessibility             | `/accessibility`             | `apps/web/app/accessibility/page.tsx`             |
| Copyright                 | `/copyright`                 | `apps/web/app/copyright/page.tsx`                 |
| Model licenses            | `/model-licenses`            | `apps/web/app/model-licenses/page.tsx`            |
| Disclaimer                | `/disclaimer`                | `apps/web/app/disclaimer/page.tsx`                |
| Agent permissions         | `/agent-permissions`         | `apps/web/app/agent-permissions/page.tsx`         |
| EU representative         | `/legal/eu-representative`   | `apps/web/app/legal/eu-representative/page.tsx`   |
| Government requests       | `/legal/government-requests` | `apps/web/app/legal/government-requests/page.tsx` |
| Supported countries       | `/supported-countries`       | `apps/web/app/supported-countries/page.tsx`       |
| Mobile surface terms      | `/mobile/legal`              | `apps/web/app/mobile/legal/page.tsx`              |
| Copyright notice form     | `/copyright/report`          | `apps/web/app/copyright/report/page.tsx`          |
| Open source notices       | `/legal/open-source`         | `apps/web/app/legal/open-source/page.tsx`         |
| Replaced versions         | `/legal/archive/<policy>`    | `apps/web/app/legal/archive/[policy]/page.tsx`    |

**What the pages describe.** The versions of 2027-01-01 describe Vercel and Neon,
where production runs. The wording about our own server was written on 2026-12-25,
was never published, and is in git (`f44d43ee25`). It goes back in only with the move
itself ([`server-operator-checklist.md`](server-operator-checklist.md)), under a new
date. A production build on Vercel stops while `/subprocessors` holds that wording.

Entity facts (legal name, notice address, governing law, venue, contact mailbox,
per-document revision dates in `POLICY_LAST_UPDATED`, canonical routes in
`CANONICAL_POLICY_ROUTES` and their aliases) come from
`apps/web/lib/legal-constants.ts`. Do not hardcode them in a page.

## Rules For Editing A Policy

1. **One canonical page per policy.** `/terms-of-service`, `/privacy-policy`,
   `/cookie-policy`, `/aup` and `/acceptable-use-policy` are permanent (308)
   redirects declared in `apps/web/next.config.ts` (and listed in
   `POLICY_ROUTE_ALIASES`). Never recreate them as
   pages, duplicate legal text that drifts is a liability, not a convenience.
2. **Every factual claim must be provable from this repository.** If the code
   does not prove it, cut the sentence or mark it as an absence.
3. **Do not promise emailed notice.** Not because there is no mail provider.
   The product mails one account at a time, including security alerts,
   account-security codes, data-export-ready mail, billing and trial notices,
   spend alerts, team invitations, scheduled-task completion mail and support
   ticket mail to the customer. The Resend row of
   `apps/web/app/subprocessors/page.tsx` is the canonical list. That mail goes
   through the Resend wrappers in `apps/web/lib/support/handoff/resend-client.ts`
   and `apps/web/lib/services/notification-email-service.ts`. The wrappers call
   the Resend HTTP API over plain `fetch` with no email package, so a
   dependency grep never found the mail path. `pnpm notify:affected` can
   mail a list of people about a security incident
   (`docs/runbooks/personal-data-breach.md`, section 5), but no notice has been
   sent that way and it has not been drilled. The claim fails for the narrower true
   reason: there is no exercised procedure that reaches a set of customers, and
   nothing announces a policy change by mail. Notice is the policy page plus `/changelog`. The original wording
   was corrected on 2026-08-14 and is banned from every published page by
   `apps/web/app/__tests__/legal-policy-set.test.ts`.
4. **Do not claim a certification.** There is no SOC 2 report, ISO 27001
   certificate or HIPAA position. `/trust` carries the dated status.
5. **Respect the trust boundaries.** Local, BYOK and Managed Cloud are separate,
   and the controller/processor split differs between them, see `/dpa` §03. A
   flat "we are the processor" clause is wrong for two of the three.
6. **Managed Cloud is in public alpha** (`MANAGED_CLOUD_STATUS` in
   `apps/web/lib/legal-constants.ts`) and open by default since 2026-06-27
   (`apps/web/lib/managed-compute-gate.ts`). Say so where it bears on a
   commitment.
7. Version the published text in `policy-versions.json` in the same change.
   Update the policy's `POLICY_LAST_UPDATED` date in
   `apps/web/lib/legal-constants.ts` when the policy is revised. `/security`,
   `/trust` and `/sla` label that date Last updated, like every other policy,
   because a targeted correction moves it without re-reviewing every row. A
   same-date correction records why in the existing version entry. Do not
   present a targeted check as a fresh review of the whole page.
8. Keep the replaced version readable. When a date moves, give the first entry
   of the new date a public `summary` of what changed, then run
   `node scripts/archive-policy-versions.mjs`. It renders the last text
   recorded under the old date, from the commit production served when a
   publication record names one that holds it, otherwise from the newest
   commit whose text matches, preferring one `origin/main` already holds, and
   adds it to `/legal/archive`, where every policy's version history lives.
   The commit an archive names must stay on the main line: CI fetches only
   branches and tags, so it cannot read a commit left behind on a deleted,
   squashed or rewritten branch. When the archiver warns that `origin/main`
   does not hold the commit yet, bring the branch into main with a merge
   commit. A version whose text no commit holds gets
   `"archive": "not-retained"` on its first entry and is listed as not kept. A
   new policy whose first version is dated after the registry's
   `recordedSince`, the day these histories began, gets a `summary` on that
   first version too, and `/changelog` lists it as introduced.
   `scripts/check-policy-versions.mjs` fails until all of this is done, when an
   archived text is not the last version recorded under its date, and when the
   commit an archive names is not on the history of the branch it checks.
9. Say whether each replaced version applied. Each record in `publications`
   in `policy-versions.json` names the day production was checked, `served`,
   a commit on main that prints the dates production served then, and `main`,
   the commit carrying the replacement at that moment: main's head when main
   has replaced the version, and otherwise the commit on the branch that
   moves the date. A version production served applied until the next
   version this site published replaced it; a version `main` had already
   replaced while production still served an older one was settled and
   replaced before it was published here, and its archive says so. When a
   branch replaces a version that no record covers, commit the move, read the
   dates production prints, add a record whose `main` is that commit and run
   the archiver again. Main's head cannot clear it while it still prints the
   date being replaced. `scripts/check-policy-versions.mjs` fails until then,
   and when production served a version the history does not record. A
   record's commits must stay on the main line, as an archive's must. If
   production publishes the replaced version before the branch lands, add a
   newer record: a version any record shows production serving reads as
   applied.
10. Announce every change to the subprocessor list. `/changelog` lists only the
    first entry of each date, so a row added to, removed from or renamed on
    `/subprocessors`, and a provider added to or removed from a row's
    `registryProviderIds`, such as a new model provider in the Managed Cloud
    row, moves its date. The entry that moves it records the page's names in
    `subprocessorNames` and its provider ids, without the `_anthropic` dialect
    suffix, in `subprocessorProviders`, and names each change in its `summary`.
    A subprocessor counts as named when the summary spells its name up to any
    parenthesis, and a provider when the summary spells its id or the label
    the product shows for it, its `label` in
    `packages/contracts/types/src/models.json` or a gateway's `displayName` in
    the model registry. Both count only as whole words, ignoring case and the
    spaces and punctuation between them, so OpenRouter names `open_router` and
    Vercel AI Gateway names `vercel_gateway`, while metadata does not name
    `meta` and Exposes does not name Expo.
    `scripts/check-policy-versions.mjs` fails when the page's names or providers
    differ from the newest recorded ones, or when they change under an entry
    whose date did not move.

`apps/web/app/__tests__/legal-policy-set.test.ts` enforces 1, parts of 2, 4 and 7
mechanically, including a prohibited-claim guard that fails if a removed claim
reappears.

## What Belongs Here

- Policy drafts and review notes that are not yet published as pages.
- Compliance posture and regulatory notes.
- Vendor submissions that attest to how we handle a vendor's user data.
- The inventory of outside companies and of what we do with personal data.
- License review notes for copied or adapted open-source code.
- Trademark risk notes and naming decisions. There are none yet; what is known about our names and
  rights is in [`vendor-register.md`](vendor-register.md#intellectual-property-records).

## What Does Not Belong Here

- Secrets, signed contracts, private customer data, or privileged legal communications.
- Third-party source code; license obligations belong in `THIRD_PARTY_LICENSES.md` and package-level notices.
- Open fix lists. The App Store and Google Play justification for each mobile feature, option and permission is [`audit/registers/mobile-store-feature-justification.md`](../../audit/registers/mobile-store-feature-justification.md).
