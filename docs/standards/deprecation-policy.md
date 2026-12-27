# Deprecation policy

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

The model lifecycle, plan and feature sections were checked against the code on 2026-12-26; the rest was
read on 2026-12-05.

How something stops existing without breaking whoever depended on it. This covers the public HTTP
surface, the CLI, the API contract that installed client builds speak, plans and prices, whole product
features, models, and the storage and export formats a customer can hold a copy of.

It does not cover internal code. Inside the repository there is no deprecation period: an unused
abstraction is deleted, and `AGENTS.md` section 9 forbids keeping a speculative compatibility layer
around for one.

## What counts as breaking

| Change                                                         | Breaking |
| -------------------------------------------------------------- | -------- |
| Adding an endpoint, a command, a response field                | no       |
| Accepting a new optional request field                         | no       |
| Widening an accepted value                                     | no       |
| Removing an endpoint, a command, a response field              | yes      |
| Narrowing an accepted value or tightening a scope              | yes      |
| Changing the meaning of an existing field                      | yes      |
| Changing a default that alters an existing caller              | yes      |
| Removing a field from an export format                         | yes      |
| Raising the minimum API contract version installed builds need | yes      |

A change is breaking based on what a caller observes, not on how the code looks. Renaming a field
and keeping the old one populated is not breaking; keeping the old name and quietly changing what
it holds is. `docs/standards/http-api-surface.md` sends every breaking HTTP change here.

## The stages

1. **Announce.** The replacement exists and works before anything is marked deprecated. A
   deprecation with no migration path is an outage with notice. The `CHANGELOG.md` entry names the
   replacement and the removal date.
2. **Warn in the product, not only in a document.**
   - A deprecated HTTP endpoint answers with a `Deprecation` header (RFC 9745) and a `Sunset`
     header (RFC 8594) carrying the removal date, which may not be earlier than the deprecation
     date (https://www.rfc-editor.org/rfc/rfc9745.html, read 2026-12-05). No shared helper emits
     these headers yet (searched 2026-12-05); the first HTTP deprecation adds one beside the
     version headers in `apps/web/lib/error-handler.ts`, not at the route.
   - A deprecated CLI command, flag or file format prints a one-line notice to stderr, never to
     stdout, so a script that pipes output is not corrupted by the warning. The CLI does this once
     per session for legacy hook event names and plugin formats
     (`apps/cli/src/features/hooks/hooks.rs`, `apps/cli/src/features/plugins/plugins.rs`).
3. **Wait.** The minimum notice period below runs from the announcement, not from the first warning
   a given caller happens to see.
4. **Remove.** The code is deleted, not left behind guarded by a flag. The removal is its own
   `CHANGELOG.md` entry.

The monthly documentation pass in `docs/runbooks/post-launch-maintenance.md` lists every
deprecation whose removal date falls in the coming month, so a removal is never late or early by
accident.

## Minimum notice

| Surface                                        | Minimum notice                |
| ---------------------------------------------- | ----------------------------- |
| Public HTTP endpoint or response field         | 180 days                      |
| API key scope semantics                        | 180 days                      |
| Minimum API contract version for client builds | Proposed, not decided (below) |
| CLI command or flag                            | 90 days                       |
| Export or import format field                  | 180 days                      |
| Price change on a paid plan                    | Takes effect only at renewal  |
| Internal package entrypoint                    | none                          |

Two things shorten the clock, and nothing else does: a security defect that cannot be fixed
compatibly, and an upstream provider withdrawing something the surface only ever proxied. Both are
announced as removals with the reason stated, and both still ship the replacement first where one
is possible.

## Installed client builds

Desktop, mobile, the CLI and the extensions send the API contract version they were built against
on every request (`packages/contracts/types/src/client-handshake-contract.json`). The server holds
the current version and the oldest one it still serves (`API_CONTRACT_VERSION` and
`MINIMUM_SUPPORTED_API_CONTRACT_VERSION` in `packages/contracts/cloud-contracts/src/client-handshake.ts`).
A build older than the minimum is refused with `CLIENT_UPDATE_REQUIRED` (HTTP 426) and told the
version it needs; a build between the minimum and the current version keeps working and is told an
update is optional (`resolveClientUpgrade` in `packages/contracts/types/src/client-capability-manifest.ts`).

One broken release can be refused without touching the contract: `AGI_MINIMUM_CLIENT_VERSIONS` on the
web deployment names the oldest build of an installed app that is answered, such as
`cli=0.0.11,chrome=0.0.6`. None is set by default, a build that sends no version is still served, and
the release feeds always answer so an old build can update itself
(`apps/web/lib/client-version-floor.ts`). Never name a new contract version in a client before the
server that accepts it has been live, and is in every version we could roll back to: a server that
does not know the version refuses that client.

Raising the minimum is the deprecation of every older installed build, and a user cannot be made to
update on the day it happens: store review and staged rollouts delay the new build. The notice
therefore starts only when the replacement build is live on every store and download channel that
ships the surface. The length of that notice is not decided: 90 days after the replacement is live
everywhere is a proposal on this page, backed by no decision record, and goes to the founder before
the minimum is first raised. On 2026-12-05 one contract version exists and the minimum equals it, so the
minimum has never been raised.

## Plans and prices

A price change is announced by email and in the product, takes effect only at renewal, and leaves
the subscriber a right to cancel first; the subscriber email is built before any repricing
(D-2026-12-02-21 in `docs/decisions/2026-12-02-founder-decisions.md`). Prices themselves are
owned by the billing catalog, never by this page. Removing a plan is in "Retiring a feature or a plan"
below.

## Model lifecycle

A model does not go through the stages above. Its provider sets the end date, and a founder rule says
when it leaves our apps. How to do it, step by step, is `docs/runbooks/model-lifecycle.md`; this section
owns only what callers and users may expect.

**The two-month rule (D-2026-12-09-01,** `docs/decisions/2026-12-09-two-month-shutdown-window.md`**).** A
model whose provider has published a shutdown date on or before two calendar months from today, or that is
already shut down, leaves the app now, on every surface. That holds even when its successor has not passed
the model gate. A successor that has not passed never takes a stable family slot because of it: the work
moves to a slot that has a certified model, or the capability is shown as unavailable.

There are two ways out, and the provider's date decides which one applies.

| Way out             | When                                                                                                                                             | What happens                                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Replaced by a newer | No published shutdown date, or one beyond the window, and the successor passed the model gate (D-2026-11-30-12) or has a dated founder exemption | `packages/ai/model-registry/scripts/family-slots.mjs` marks it deprecated, then removes it, and refuses to skip the first move. A model with no provider date gets that day's date, so it stops being offered at once: this step gives no notice |
| Inside the window   | The published date is two calendar months away or less, or past                                                                                  | It goes straight to `packages/ai/model-registry/catalog/retired-models.json` with `replacedBy` naming a successor where one exists. Its routes, probes, family slot, plan entries and free pools leave in the same change                        |

What holds in both cases:

- A retired ID cannot come back by accident: the registry refuses an ID listed in `retired-models.json`.
  The record also lets an old chat still show the model's name.
- A caller that names the family slot or Auto keeps working when the slot has a certified holder. A caller
  that pinned the model must move.
- A catalog row carries the provider's date as `deprecation_date`. From that date `isModelLive` in
  `packages/contracts/types/src/model-catalog.ts` reports the model unavailable, whatever else was done.
- Every family's `fallbackChain` in `packages/ai/model-registry/catalog/model-families.json` is empty (read
  2026-12-26), so nothing takes over by itself after a bad promotion. Recovery is a rollback to the
  previous model (`knowledge-base/40-systems/model-catalog-and-routing.md`).

`packages/ai/model-registry/scripts/shutdown-window.mjs` lists the rows inside the window. It runs weekly in
`.github/workflows/model-probe.yml`, not on pull requests. A row kept on purpose is declared in
`packages/ai/model-registry/catalog/shutdown-window-exceptions.json` with its known-flaws row and a deadline.
A date that a provider announced and nobody copied onto the row is invisible to the check. The rule itself is
tested in `packages/ai/model-registry/tests/shutdown-window.test.mjs`. Open today:
MODELS-TRANSCRIBE-WINDOW-2026-12-26.

Providers publish their own notice periods, and a preview model can end within weeks, so the window cannot
protect it. Read the provider's page before relying on a date: OpenAI
(<https://developers.openai.com/api/docs/deprecations>) and Google
(<https://aistudio.google.com/docs/deprecations>), both read 2026-12-26.

### Open question: what API customers are promised

The public API page makes a promise that our model rules do not keep. `/api-docs`, "Deprecations"
(`apps/web/app/api-docs/page.tsx`), says that a leaving model is announced before it goes, shows its
`deprecation_date`, and is no longer listed from that date. Under D-2026-12-09-01 the model leaves up to two
months **before** that date, and without any notice when the date was already inside the window when we learnt
of it. A model replaced by a newer one gets no notice either: the previous versions retired on 2026-12-23
and 2026-12-24 carried no `deprecation_date` in the build production serves (D-2026-12-23-02; on main, not
deployed).

This is not settled here. The founder has to choose:

- keep both rules for the apps and the API, and correct the public page to promise only that; or
- give callers of the API a notice period, so that a model stays callable by its ID longer than it is offered
  in the apps.

Until then, do not change the public promise and do not write either version anywhere else. Whether a model
removed under the rule so far was callable with an API key is unknown.

## Retiring a feature or a plan

This is for removing something whole: a plan, a mode, a page, a choice in a menu. It starts with a decision
record. Nobody removes a feature because it looks unused: a request to remove working behaviour from users is
a product decision, and a plan is always the founder's (D-2026-11-30-30).

1. **Decide, and name what replaces it.** The record says what goes, why, what a person uses instead, and
   which earlier decision it replaces.
2. **Find who has it.** Paying accounts first, then saved settings, running work, scheduled work, links and
   installed older apps. If anyone pays for it, decide their move before anything else. No record sets a
   minimum notice for removing a feature people pay for. Until one does, ask the founder.
3. **Say what every stored value now means.** Old rows, device caches, links and older apps will keep sending
   the old value. One function reads it, and it never grants more than before. Applied migrations are not
   edited; a default that still writes the old value gets a new migration.
4. **Keep what people made.** Finished work, history and files stay readable. Removing data needs its own
   explicit action by the person (`AGENTS.md` section 9).
5. **Remove it on every surface in one change**, including the menu, command palette, shortcuts, settings,
   deep links, notifications, translations and the server's refusal text. An old address redirects or keeps
   opening something useful.
6. **Close the outside.** Archive the price in Stripe and the store product, with the founder's approval, and
   add an alert if someone could still be charged.
7. **Correct the words.** Help articles, pricing page, public documentation, comparison pages, store text,
   `docs/qa/` steps and `docs/product/`. Legal text only with a new version.
8. **Retire the identifiers, do not reuse them.** This covers feature, ledger and requirement IDs, plan keys
   and event names (`knowledge-base/90-meta/maintenance-guide.md`, the row "A feature was removed").
9. **Record it.** A "Removed" entry in `CHANGELOG.md` says what is gone and what to use instead. Close open
   defects of the feature with the reason.
10. **Look after the release.** Search for the old name, read the alert, and count how often the old value
    still arrives. Delete the reading of the old value only when it no longer does.

### Two worked examples

Both are implemented on main and not deployed (2026-12-26), so step 10 is still ahead for both.

| Step          | The Basic plan (D-2026-12-24-05)                                                                                                                                                                               | The choice of a task, "AGI Work" (D-2026-12-24-01)                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Replacement   | Free or Premium, and buying credits without a plan (D-2026-12-24-06, switched off)                                                                                                                             | One chat: the person asks in words and the server decides (`resolveTurnWorkMode`)                                                         |
| Who had it    | Nobody could buy it: checkout was never open and no active subscription existed on 2026-11-28. The record asks for a second check before release                                                               | Everyone with a plan that includes tasks                                                                                                  |
| Stored values | `REMOVED_PLAN_KEYS` in `packages/contracts/types/src/renamed-plan-keys.ts` reads `basic` as Free, never as a paid plan. Migration 0487 stops invites from writing it                                           | Wire values, columns and analytics names stay. An older app that sends the old value keeps working, and a saved choice is dropped on load |
| What is kept  | The applied migrations that name it                                                                                                                                                                            | Past tasks, and running one again; the address `/agi-work`                                                                                |
| Outside       | The founder archives the Stripe price. `apps/web/lib/services/billing-removed-plan-alert.ts` raises an alert if Stripe still charges someone                                                                   | Nothing outside                                                                                                                           |
| Side effect   | What began at Basic now begins at Premium. Free's allowance had to be set again                                                                                                                                | Asking in words is the only way left, so the request is read in every language the product ships                                          |
| Tests         | `packages/contracts/types/src/__tests__/billing-plan-catalog.test.ts`, `apps/web/lib/services/__tests__/billing-removed-plan-alert.test.ts`, `apps/web/db/neon/invite-plan-defaults-to-free-migration.test.ts` | `packages/ai/routing/src/__tests__/work-task.test.ts`                                                                                     |
| Changelog     | Missing on 2026-12-26; it needs its entry before the release                                                                                                                                                   | Present, under "one chat for questions and tasks"                                                                                         |

Two lessons. A removal is cheap before anyone pays and expensive after, so decide early. And the old value
always outlives the feature: write its reading first, then delete the feature.

## Data a customer holds

An export format is a contract with a customer who has a file on their own disk, and they cannot
be asked to re-export. A field is therefore never removed from an export without the full notice
period, and an importer accepts every version of the format it has ever written.
`docs/runbooks/vendor-migration.md` covers the formats and how to move between providers.

## Known gaps

- The notice before the oldest supported API contract version is raised is not decided (above).
- No minimum notice is decided for removing a feature that people pay for.
- The API page disagrees with the two-month rule and with how a replaced model leaves (above).
- No shared helper sends the `Deprecation` and `Sunset` headers yet (above).

## Related documents

- `docs/runbooks/model-lifecycle.md`: how to add, promote, roll back and retire a model
- `docs/standards/http-api-surface.md` and `docs/standards/cli-command-surface.md`: what is public
- `docs/company/decisions-and-approvals.md`: who approves a plan, price or model change
- `docs/specs/README.md`: how the feature that replaces another is proposed
