# Model lifecycle: add, evaluate, promote, roll back, retire

Status: Current
Owner: Provider/platform
Last updated: 2026-12-26

How to bring a model or a provider into AGI, change which model a family uses, undo that, and take a
model out. Follow the steps in order. The words used here (model, route, family slot, qualification)
are explained in [`model-registry.md`](../architecture/model-registry.md).

This page describes `main`. Production can serve an older catalog and older ranking rules: compare the commit in
[`release-architecture.md`](../architecture/release-architecture.md), "Current state", before you say what a customer gets.

This runbook does not cover a provider that is down now
([`provider-outage.md`](provider-outage.md)), the free promotional models
([`free-quota-models.md`](free-quota-models.md)) or old API versions and app builds
([`deprecation-policy.md`](../standards/deprecation-policy.md)).

## Before you start

**Everything ships with a deploy.** The catalog is compiled into each app. A change here reaches the
web server and the public desktop app at the next web deploy, and mobile, Chrome, VS Code and the CLI
at their next release. Only a route change and a switch-off work without a deploy
([`provider-routing.md`](../architecture/provider-routing.md), Changing the route at run time).

**What costs money.** `pnpm probe:models` and `pnpm evals:live` call providers and are billed. Do not
run them without approval of that exact run. The other commands on this page are free.

**Who decides.** The files are in `packages/ai/model-registry/catalog/`.

| Decision                                                    | Who                                             | Where it is recorded                                                          |
| ----------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Add a model, a route or a price                             | Provider/platform owner, by pull request        | `verificationLog` in `models.curation.json`, with the source page and the day |
| Spend on a probe or an evaluation                           | Founder                                         | The pull request                                                              |
| Move a family slot, forward or back                         | Founder (D-2026-12-08-06); engineering proposes | The slot in `model-families.json`                                             |
| Serve a model that has not passed its tests                 | Founder, as a dated decision                    | `ownerExemption` on the slot, and a record in `docs/decisions/`               |
| Say a reseller may serve our customers (`commercialStatus`) | Founder                                         | `model-routes.json`                                                           |
| Use a provider from a legally excluded country              | Founder, for one named route                    | `residencyAdmission.exemptRoutes` in `routing-policies.json`, and a decision  |
| Keep a model inside the two-month window                    | Founder                                         | `shutdown-window-exceptions.json`, with a known-flaws row and a deadline      |
| Lift a stored restriction after a hold is removed           | A platform admin                                | `/admin`, section `models`, and the audit log                                 |

## The stages of a model

```mermaid
stateDiagram-v2
  [*] --> discovered: imported or seen
  discovered --> registered: row written and checked
  registered --> probed: it answered us
  probed --> evaluated: scores exist
  evaluated --> canary: small share of traffic
  canary --> promoted: holds the slot
  evaluated --> promoted: allowed shortcut
  promoted --> deprecated: leaving
  registered --> deprecated: leaving
  deprecated --> removed: gone from the catalog
  removed --> [*]
```

The diagram leaves out `benchmarked`, `shadow` and `observed`. The full list, the allowed moves and
the reason for each shortcut are in `packages/ai/model-registry/scripts/lifecycle-stages.mjs`. A stage
is a claim about work that was done, so it always carries a date and a source. A model can be
deprecated from any stage. It can be removed only after it was deprecated.

## Add a model

1. **Read the provider's own pages today.** Note the exact id, the context and output limits, the
   price with every band, what it can read and do, its data terms and any shutdown date. Do not use
   memory or a third-party list as the source.
2. **Check that it is allowed.** A chat model that reads only text is not offered (D-2026-12-22-03).
   An open-weight model is served through the approved gateway hosts, and a closed one by its creator
   (D-2026-12-22-01).
3. **Write the row** in `models.curation.json`: identity, `openWeight` and `license`, `costOverride`,
   `contextOverride`, `capabilitiesOverride`, `releasedOverride`, `deprecation_date`, `tierPolicy` and
   `lifecycle` at `registered`. Leave an unknown fact null; never guess it. Add a `verificationLog`
   entry.
4. **Add its other routes**, if any, in `model-routes.json`. A gateway route needs an `upstreamPin`
   with the approved hosts, the region and the source.
5. **Decide the plan.** Name it in `tierAllowedModels`. If Auto may use it, that happens through a
   routing slot, not here (see Let Auto use it).
6. **Compile and check** (see Checks).
7. **Probe it**, once approved. `pnpm probe:models` asks one tiny question of every registered model
   whose key you hold, through the real adapter, and writes `probes.json`. It cannot be limited to one
   model, so set only the keys you mean to use. `--advance` moves the models that answered to
   `probed`. `--tools` also asks whether they call a tool.
8. **Evaluate it** (see Evaluate a model).
9. **Open the pull request.** `.github/workflows/evals.yml` runs the certification gate on every model
   and route the branch adds. It wants a signed file in a `certifications` folder under `tools/evals/`;
   the format is in `tools/evals/README.md`. No such file exists yet, so the check stays red for a new
   model until someone writes the first one. It is not a required check: a red certification does not
   block the merge, so the reviewer must look at it.
10. **Update what customers read** in the same change (see What customers are told).

A new model can be offered as a pick without holding a family slot. It still needs steps 1 to 6 and
10, and step 9 still judges it.

## Let Auto use it

A family slot says which model of a family is the live one (`model-families.json`). A routing slot says
which family Auto uses for a kind of work (`auto.slots` in `routing-policies.json`). Auto reaches a
model only through a routing slot.

1. If the family is new, add it to `model-families.json` with its id pattern and required capabilities.
   Its first model is marked as seeded.
2. Point a routing slot at it: `"modelKey": "family:<provider>/<family>"` in an entry of `auto.slots`.
3. For a new slot, name it in `preferredSlots` of each task that should use it, and in
   `tierAllowedSlots` of each plan that may.
4. Run Checks and the routing conformance test,
   `packages/ai/routing/src/__tests__/auto-route-conformance.test.ts`.

## Add a provider

Do these before step 3 above.

1. **Terms.** Read who operates it, from which country, where it processes and stores content, how
   long it keeps it and whether it trains on it. Write the record in `provider-governance.json`:
   `operatorJurisdiction`, `inferenceLocation`, `storageLocations`, `dataRetentionClass`,
   `trainsOnInputs`, `zeroDataRetentionAvailability` and `qualification`, with the source and the day.
   If you could not verify a fact, write `unknown`.
2. **Adapter.** A provider that speaks a standard protocol needs only a gateway or harness entry
   ([`add-a-gateway.md`](../development/add-a-gateway.md)). A provider with its own protocol needs an
   adapter package (`packages/ai/providers/README.md`).
3. **Harness.** Add it in `harnesses.json` with only the features the adapter implements, and add the
   host in `provider-hosts.json`.
4. **Account and key.** Opening an account and paying is a founder action. The key goes into the
   deployment's settings, never into a file. Register its name in `apps/web/.env.example`.
5. **Security review** of the new destination for customer content, and the subprocessor page. A
   provider that can serve managed traffic must be named there; `pnpm check:subprocessor-coverage`
   fails otherwise. That page gives customers a period to object after a change is published. Read it
   before you choose the switch-on day.

## Evaluate a model

An evaluation runs a fixed set of questions through the model and grades the answers. It is the only
evidence here that a model is good enough. A probe shows only that it answers.

1. Get approval for the spend. A route priced above the median is refused without `--allow-costly`.
2. Measure the model that holds the slot now, if it has no baseline:
   `pnpm evals:live --model <active model key> --baseline`.
3. Measure the candidate: `pnpm evals:live --model <candidate model key>`.
4. Compare: `pnpm evals:gate --family <family id> --candidate <candidate model key>`. It fails if any
   suite drops, or if cost or slowness rises, past `tools/evals/gate-policy.json`. The safety suites
   allow no drop, and a weak baseline never lowers the bar.
5. Commit the files it writes under `tools/evals/measurements/`.

The suites, the graders and the committed baselines are described in `tools/evals/README.md`. Most
slots have no baseline today, and most models now serving do so under an owner exemption, not a
passed gate.

## Promote a model into a family slot

1. See where things stand: `pnpm models:families`.
2. Dry run: `pnpm models:families:promote --slot <family id>`. Without `--apply` it writes nothing. It
   checks the family's gates, the stage, an answered probe and the evaluation gate, and prints each
   refusal. If it says only "no eligible promotion", a family gate failed; step 1 names which.
3. After the founder approves: the same command with `--reason "<why>" --apply`. It updates the slot
   and the model's stage together, recompiles, runs the package tests, and puts both files back if
   anything fails.
4. If the founder accepts a model without the evidence, write the decision record first, then add
   `--owner-exemption <decision id> --exemption-reason "<why>"`. The tool still refuses a model that
   never answered a probe, and it records what was waived.
5. Run the checks, open the pull request and deploy.
6. Watch it for a day: `/admin`, section `models` (Routing health), and the product's error rate.

A slot can send a share of its traffic to a new model first. The slot's `canary` block and the release
ledger in `routing-policies.json` hold that, and
`packages/ai/routing/src/promotion/release-cli.mjs` (`status`, `advance`, `rollback`) writes it. No
slot has one today, so this step has never been used on real traffic.

## Roll back a promotion

Pick the first one that applies.

1. **The model itself is failing now.** Switch it off: `/admin`, section `models`, kill switches. It
   takes effect within the flag cache time, about half a minute by default. A person who picked the
   model gets a refusal, and Auto uses another model.
2. **One provider of it is failing.** Do not roll back. Move the route at run time, or switch off that
   route.
3. **The new model is worse.** Put the previous web deployment back
   ([`release-rollback.md`](release-rollback.md)). This is the way back that D-2026-12-23-02 names. It
   also undoes everything else in that deployment.
4. **The previous model is still in the catalog.**
   `pnpm models:families:rollback --slot <family id> --reason "<why>"`, then the same with `--apply`,
   then deploy.

**Option 4 works for no slot today.** Checked on 2026-12-26: every slot that has a `previous` model
has one that already left the catalog, and the rest never had one. The dry run still prints "would
roll back", because it does not check this. With `--apply` the compiler refuses the slot and the tool
puts the files back. To use option 4, first bring the older row back from Git history, take its id out
of `retired-models.json`, and check that the provider still serves it.

If you expect to need a way back, keep the old model in the catalog for some days after the promotion
and retire it in a later change.

## Retire a model

### When a model must leave

- **Two calendar months before its provider shuts it down (D-2026-12-09-01).** A model whose published
  shutdown date is two months away or less leaves the app now, even when its successor has not passed
  its tests. The successor does not get the slot because of that: the work moves to a slot with a
  tested model, or the feature shows as unavailable.
- **When a newer version of its family has passed the gate (D-2026-11-30-12).** The catalog keeps only
  the newest model of each family.

Dates count only when they are on the row (`deprecation_date`). A date announced on a provider's page
and never copied is invisible, so read the providers' pages each month.

`pnpm --filter @agiworkforce/model-registry check:shutdown-window` lists every model inside the window.
It runs each Monday in `.github/workflows/model-probe.yml` and never on a pull request.

### Steps

1. **Find what uses it**: its family slot, `tierAllowedModels`, the slots in `routing-policies.json`,
   `apps/web/config/free-pools.json`, each provider's `defaultModel`, and any feature with one fixed
   model, such as voice or images.
2. **Choose the successor**, if there is one. `replacedBy` is what people are pointed to. If a routing
   slot loses its last model, give the slot `unavailable` with a reason in `routing-policies.json`.
3. **Take the references out first**: the family slot, routing slots, plan entries, free pools, provider
   defaults and the package tests that name or count the model. The next two commands run the package's
   tests and put the catalog back when one fails, so a leftover reference undoes them. The dry run does
   not show this.
4. **Deprecate.** From `packages/ai/model-registry`, run
   `node scripts/family-slots.mjs retire --model <model key> --apply`. The row stays and is marked
   deprecated, with today's date if it had none.
5. **Remove.** Delete its probe record from `probes.json` and its entry in `model-routes.json` (nothing
   fails if you forget the routes). Then run the same command with `--remove --apply`. It takes the row
   out and writes a record in `retired-models.json`: name, developer, context window, capabilities and
   the day. Inside the window, do both steps in one change. The record is why an old chat still shows a
   name, and why the id cannot come back by accident.
6. **Name the successor by hand.** The command leaves `replacedBy` empty. Set it in
   `retired-models.json` to a model that is in the catalog, or people are not told what to use instead.
   Record the retirement in `verificationLog`.
7. Checks, pull request, changelog, deploy.

### Keep a model past the window

Only the founder may decide this, and only for a stated reason, such as a feature with no other model.
Add the model to `shutdown-window-exceptions.json` with the known-flaws row that tracks it and a
deadline. Add it only once it is inside the window. The check then prints it and stays green until the
deadline.

On 2026-12-26 the check fails: one model, the one behind dictation, entered the window that day with
no exception (`MODELS-TRANSCRIBE-WINDOW-2026-12-26`). It stays red until the model leaves or an
exception is recorded.

## Retire a provider

1. List its routes: every entry in `packages/ai/model-registry/generated/registry.json` with that
   `provider`, `operator` or `downstream` operator.
2. For each model, check that another allowed route is left. A model with none leaves too.
3. Set `qualification` to `disabled` with the reasons, or remove the routes. The first server that runs
   the new catalog also stores a `disabled` route as a restriction, so putting an older version back
   does not reopen it.
4. Remove the harness, the host and the settings, then have the key revoked at the provider.
5. Update the subprocessor page, the privacy page and the
   [vendor register](../compliance/vendor-register.md) in the same release.

## Checks

```bash
pnpm sync:models
pnpm sync:models:check
pnpm --filter @agiworkforce/model-registry test
pnpm check:model-catalog
pnpm check:model-registry-integrity
pnpm check:model-id-literals
pnpm check:eval-safety-floor
pnpm check:subprocessor-coverage
```

Then run the routing tests and, because the generated files include Rust copies, the tests of the
`agiworkforce-model-registry` crate. Both go through the job wrappers in `scripts/dev/`. Commit the
inputs and all generated files together.

## What customers are told

| Event                            | What the product does                                                                                                                                                                                                                             | What you must write                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A model is added                 | It appears in the pickers its plans allow                                                                                                                                                                                                         | A `CHANGELOG.md` entry in plain words                                              |
| A slot moves                     | Auto uses the new model. A chat saved on the old one keeps it until it is removed                                                                                                                                                                 | A `CHANGELOG.md` entry                                                             |
| A model has a future end date    | The Models page marks it Retiring with the day, `GET /api/llm/v1/models` carries `deprecation_date`, and the API documentation page lists it. The web picker warns only in the last 30 days, which a model removed two months early never reaches | Nothing more, if the date is on the row                                            |
| A model is gone                  | Web and mobile say in the chat that the model was retired, and name the successor when the person's plan includes it. Messages stay. On web the chat continues on Auto until they pick again                                                      | A `CHANGELOG.md` entry; a help page if a feature changes                           |
| The same, in other apps          | Chrome, VS Code and the CLI do not name the successor (`RETIRED-MODEL-NOTICE-SURFACES-01`, `CLI-RETIRED-MODEL-NO-NOTICE-01`)                                                                                                                      | A line in their release notes                                                      |
| An API caller names a gone model | The code refuses the request with `model_route_unavailable`. Another model never answers in its place                                                                                                                                             | See the open question below                                                        |
| A new provider sees content      | Nothing by itself                                                                                                                                                                                                                                 | `/subprocessors` and `/privacy` in the same release; legal text has its own review |

**Open question.** The API documentation page says a model is announced before it goes and stays
listed until its `deprecation_date`. The two-month rule takes it out earlier, and with no notice when
the provider's date is already close. A model replaced by a newer version gets no notice either: it is retired
at once (`docs/standards/deprecation-policy.md`, "Open question: what API customers are promised"). The founder has to choose which one holds. Until then, do not
promise API customers a notice period.

## Records to leave behind

A finished change has all of these: the `verificationLog` entry, the slot's promotion record or the
retirement record, the probe and measurement files if a run was approved, the decision record if
anything was waived, the changelog entry, and the known-flaws row updated or deleted. The commit
message names the decision ID.

## Known limits

- No model has gone through a canary or a shadow run in this catalog.
- The weekly CI drill of the slot rollback uses the dry run, so it cannot see that no rollback would
  succeed today. It also runs only after the canary job passes: on 2026-12-21 that job failed and the
  drill was skipped.
- Retirement has no `pnpm` command of its own; it runs through `node scripts/family-slots.mjs`.
- Prices are compared with a public snapshot only when someone runs `pnpm check:pricing-drift`
  (`MODEL-PRICING-DRIFT-UNSCHEDULED-01`).
- Some models have one allowed managed route, so retiring a provider can strand them
  (`ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01`).

## Related documents

- [`model-registry.md`](../architecture/model-registry.md): what every field means.
- [`provider-routing.md`](../architecture/provider-routing.md): how a route is chosen.
- `tools/evals/README.md`: suites, gates, certification files and committed baselines.
- `docs/decisions/2026-12-09-two-month-shutdown-window.md` and
  `docs/decisions/2026-12-22-closed-models-from-their-creator.md`: the rules above in full.
- [`post-launch-maintenance.md`](post-launch-maintenance.md): the weekly and monthly calendar.

## External references

Read 2026-12-26. Provider pages to check each month for shutdown dates:

- OpenAI: https://developers.openai.com/api/docs/deprecations
- Anthropic: https://platform.claude.com/docs/en/about-claude/model-deprecations
- Google: https://aistudio.google.com/docs/deprecations (its dates are the earliest possible day)
