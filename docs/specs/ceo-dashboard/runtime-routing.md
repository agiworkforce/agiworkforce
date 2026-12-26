# Runtime provider and route control

Status: The route override is implemented on main and deployed; the generation override is not implemented
Owner: Model catalog and routing (provider-routing lane), with the admin console and the
agent harness for their halves
Last updated: 2026-12-26

The design for D-2026-12-08-09 and D-2026-12-08-10
(`docs/decisions/2026-12-08-staff-console-roles.md`): the console changes, at runtime and without a
deploy, which provider or route serves a model, with staged rollout, health gates, a kill switch and
one-step rollback, resolved through the registry seam and never by a hand-edited model ID. It
narrows the "Runtime model family and plan limit overrides" section of `README.md` in this folder.
Everything after "What is built" is the design as written on 2026-12-08, in the words of that day;
its line references are to the tree on that date.

## What is built

Read against the code on 2026-12-26. Merged by PR 682.

| Part of the design  | State                                                                                                                                                      | Where                                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Resolver input      | Implemented. `operatorRouteOrder` is applied after health and credential and before cost, and it outranks a warm cache                                     | `packages/ai/routing/src/auto.ts` (`rankRoutes`); `packages/ai/routing/src/__tests__/operator-route-order.test.ts` |
| State and decoding  | Implemented as designed: one flag per model, the provider as the variant, decoded by listing the compiled catalog                                          | `apps/web/lib/server/managed-cloud-routing/route-overrides.ts`; `apps/web/lib/feature-flags/route-override-key.ts` |
| Stages              | Implemented: `off`, `cohort` (our own staff plus named accounts), `percent:N`, `all`                                                                       | The same two files                                                                                                 |
| Set and roll back   | Implemented. The CEO alone, with a step-up proof bound to model, provider and stage, a typed phrase and an audit record. `off` is the kill switch          | `apps/web/app/api/admin/routing/route.ts`; `route-override-admin.ts` beside `route-overrides.ts`                   |
| Health gate         | Implemented. A stage past the cohort is refused with too few samples, or when the route trails the compiled one by more than three governed settings allow | `routeHealthGateRefusal` and `readRouteHealthGate` in `route-override-admin.ts`                                    |
| Proposals           | Implemented. Engineering proposes; the proposal is an audit row and changes nothing                                                                        | `apps/web/app/api/admin/routing/proposals/route.ts`                                                                |
| Failover            | Implemented. An outage on the chosen route moves the turn to the compiled route                                                                            | `apps/web/app/api/llm/v1/chat/completions/lib/managed-failover.operator-route.test.ts`                             |
| Panel               | Implemented, with a preview of the decision the caller would get                                                                                           | `apps/web/features/admin/components/RoutingControlPanel.tsx`                                                       |
| Wider targeting     | Not implemented. The control writes the four stages only, not country, plan, app or version                                                                | `routeOverrideDefinition` in `route-overrides.ts`                                                                  |
| Automatic halt      | Not implemented. A person stops a route                                                                                                                    |                                                                                                                    |
| Generation override | Not implemented. A new generation is `pnpm models:families`, gate evidence and a deploy                                                                    | `docs/runbooks/model-lifecycle.md`                                                                                 |

A staff-cohort override was seen working on a local build on 2026-12-08: the chosen provider served
staff while customers stayed on the compiled route (`staff-roles.md`, Status). No override has a
recorded run in production.

The device class and operating system that the design calls missing exist now as advisory flag
conditions. The evaluator withholds them from every `routing.` flag
(`apps/web/lib/feature-flags/advisory-flag-scope.ts`), so they cannot steer a route.

## Two controls, only one buildable now

| Control                                                                           | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Route override**: the same model served through a different provider or gateway | Buildable. The compiled catalogue registers 345 routes; 22 models carry more than one managed-cloud route, and 13 of them have two or more routes that pass static managed admission (`explainRouteAdmission`, `packages/ai/routing/src/auto.ts:1695`, run 2026-12-08 for task `general`, tier `max`, no workspace policy; health, credentials and residency are request-time and not included). Examples: the Claude, GPT and Gemini Pro models, direct or OpenRouter; Grok direct or Vercel Gateway. |
| **Generation override**: a different model inside a family                        | Blocked, unchanged. Each family slot compiles one model and no previous model (`README.md` lines 165 to 169). D-2026-12-08-06 stands for generation changes: a proposal, CEO approval, `pnpm models:families` promote or rollback and a deploy.                                                                                                                                                                                                                                                        |

A route override is never a model substitution: the canonical model stays the one Auto or the user
chose, so a user-named model is honoured. It applies only to the Managed Cloud trust mode; Local
and BYOK requests use the user's own providers and are never overridden (AGENTS.md section 6).

## Where the state lives

In `feature_flag_definitions`, the existing single owner of runtime configuration (AGENTS.md
section 3; a separate table was rejected in `README.md` lines 170 to 173). The two encoding
blockers are solved the way the kill switches already solve them:

- **Key:** `routing.route.<model slug>`, slugged by the kill-switch slug function
  (`apps/web/lib/feature-flags/kill-switches.ts:54-71`). Checked 2026-12-08: no two compiled model
  keys share a slug, and the longest key is 73 characters, inside `FLAG_KEY_PATTERN` and the
  120-character limit (`flag-definition.ts:50,63`).
- **Variant:** the provider id of the chosen route, plus `off`. Every route id is
  `<provider>/<model key>` and no model has two routes on one provider (checked 2026-12-08), so the
  provider names the route exactly. All 25 provider ids match `VARIANT_PATTERN`
  (`flag-definition.ts:51`).
- **Decoding:** by enumerating the compiled catalogue, never by parsing the slug, as
  `switchedOffWhere` does (`inference-kill-switches.ts:63-69`). A key whose slug names no compiled
  model, or a variant naming no compiled managed-cloud route of that model, decodes to nothing,
  so the compiled ranking stands. The catalogue stays the ceiling.
- `routing.` keys are already server-only (`routing-flags.ts:75-82`), so clients never see them.

## Shape: one constrained stage, not free-form rules

The console writes one shape only: a provider and a stage, `off`, `cohort` (account or workspace
list), `percent:N` or `all`. Audit detail strings are cut at 256 characters
(`apps/web/lib/security-audit.ts:581-584`), so a whole rules array cannot be restored from an audit
row; the stage string can. Writes go through a dedicated route, as platform levers do
(`flag-admin-service.ts:93-99`), which validates against the compiled catalogue, requires step-up
and the CEO capability (Engineering proposes, D-2026-12-08-06 and 09), and is the only writer:
the generic flag write and the stale clean-up refuse `routing.route.*` keys, the way they refuse
levers (`stale-flags.ts:87-99`). `expiresAt` stays null.

## Read path

The `routing.` prefix is already evaluated for every managed chat turn
(`apps/web/lib/services/model-rollout/rollout-routing-inputs.ts:73-86`), so this adds no store
read. Definitions are cached per instance for `FEATURE_FLAG_DEFINITION_CACHE_TTL_MS` (default 30 s,
`flag-config.ts:18`). It is not wholly off the request path: an expired cache awaits one shared read
(`flag-store.ts:200-217`) and subject overrides are read per evaluation. A store that cannot be read
returns no definitions on the non-strict read (`flag-store.ts:229-232`), which here means the
compiled ranking: fail to the compiled value. Propagation delay shown in the console: one TTL.

## Resolver input

A new pure request field in `packages/ai/routing`, `operatorRouteOrder: Record<modelKey, routeId>`,
applied in `rankRoutes` (`auto.ts:1504-1515`) after health and credential and before observed
penalty and cost. Neither existing field fits: `preferredRouteId` yields once it costs more than
1.25 times the cheapest (`auto.ts:851,1519-1535`), and `requiredRouteId` refuses aliases and fails
when the route is unhealthy (`auto.ts:2184-2224`). The override wins over cache affinity, so a
change costs one cold cache per conversation. Absent, ranking is unchanged and the conformance
fixture is byte-identical.

## Targeting (D-2026-12-08-10), on the existing flag conditions

| Dimension            | Server source                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Country              | `x-vercel-ip-country` (`flag-evaluation-service.ts:18,30-33`). Absent locally.                                                                                                                   |
| Region               | Today the deployment's data region (`flag-evaluation-service.ts:50`), not the user's. The workspace residency region (`request-processor.ts:5964`) would be a new condition.                     |
| Surface              | `resolveAuthenticatedSurface`, bound to the credential (`request-processor.ts:4806`; `free-chat-surface-policy.ts:63-80`).                                                                       |
| App version          | `x-agi-client-version` (`packages/contracts/cloud-contracts/src/header-names.ts:14`). Claimed by the client; acceptable because a target never grants access, and every route is still admitted. |
| Plan                 | `subscription.plan_tier`, from the server.                                                                                                                                                       |
| Cohort, account list | `userIds` and `workspaceIds`, at most 500 (`flag-definition.ts:69-70`). Named cohorts do not exist.                                                                                              |
| Stable percentage    | `rollout.percentage` or `ramp`, hashed on flag, rule and user or workspace (`evaluate-flags.ts:138-146,211-213`), so a user stays on one side.                                                   |
| Device class, OS     | **Missing.** No trusted server source was found. Client hints or the native user agents are candidates; which surfaces send them is unknown.                                                     |

## Health gates

- **Per request:** an unhealthy override target sorts below healthy routes, because health is
  ranked first (`auto.ts:1511`); unfunded and policy-excluded routes are withdrawn
  (`auto.ts:1142-1157`). Route and provider kill switches still remove routes outright.
- **Stage advance:** the console compares the target with the incumbent route over the
  route-health window: `sampleCount`, `successRate`, `serverErrorRate`, `timeoutRate` and
  `ttftP95Ms` (`route-health-store.ts:599-616`). It refuses to advance below a minimum sample count
  or past a regression bound. The bounds belong in the configuration registry (D-2026-12-08-11).
- **Automatic halt:** none exists today. Unknown whether one is wanted; a later wave could run the
  same check on a schedule and kill the flag, with an audit row from a system actor.

## Kill switch and rollback

The kill switch is the flag's own `killSwitch`. It serves `off`, the compiled ranking, immediately
(the `off` variant is mandatory, `flag-definition.ts:186-190`). Rollback restores the previous
stage string from the last audit row, reusing `readLastAuditedChanges`
(`apps/web/lib/server/audit-last-change.ts:59`), as levers do (`platform-lever-admin.ts:147-155`).
Audit: `feature_flag_changed` with actor, role, key, stage before and after, and version, in the
append-only `security_audit_logs` (D-2026-12-08-05).

## Rust surfaces

D-2026-11-28-12 (`docs/decisions/2026-11-28-founder-decisions.md:103-107`) makes TypeScript
canonical for managed routing, and managed clients never override server routing. The Rust
resolver has no runtime state, canary or route preference (`AutoRoutingRequest`,
`crates/agiworkforce-model-registry/src/lib.rs:123-147`), and needs none for this: the desktop
(the hosted web app) and the CLI send managed turns to `/api/llm/v1/chat/completions`
(`apps/cli/src/models/streaming.rs:566`), where the server picks the route. Surface difference to
record in `audit/ledger/feature-surface-map.json` when a generation override exists: CLI cloud
code picks the model key on the client (`apps/cli/src/lib.rs:3276-3281`). A route override is not
affected.

## First slice, buildable and checkable locally

1. Routing (this lane): `operatorRouteOrder` in `rankRoutes`, with tests. The conformance fixture
   must be unchanged.
2. Web flags: decode `routing.route.*` in `routingFlagInputs` (`routing-flags.ts:37-61`) against
   the compiled catalogue.
3. Agent harness (agent-harness-engineer, second step): thread the decoded field through
   `buildManagedCloudRoutingRequest` (`routing-request.ts:144-157`). Unknown: whether failover
   re-resolution in `managed-failover.ts` carries it.
4. Admin: a dedicated route and a panel offering only admitted routes, with stage, step-up,
   confirmation, audit and rollback.
5. Seen working: local database and an internal-staff cohort; one model switched to its gateway
   route. The proof is the routing decision trace
   (`apps/web/lib/services/model-rollout/routing-decision-trace-service.ts`), with no provider call
   (the spend allowance is none). Rollback and kill switch both restore the compiled route.

Not in the first slice: generation overrides; the device class and OS conditions; named cohorts;
other callers of `resolveAutoRoute` that do not use the rollout inputs (artifacts, cloud code).
