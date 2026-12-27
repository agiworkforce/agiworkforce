# HTTP API surface

Status: Current
Owner: Web surface maintainers
Last updated: 2026-12-26

The public HTTP contract: which endpoints exist, which credential each one takes,
and what a caller is guaranteed. The marketing page for the same surface is
`/api-docs` in `apps/web`; the machine-readable description is
`apps/web/public/openapi.json`, served at `/openapi.json` and rendered as the
reference in `apps/web/content/docs/api/`. This file is the reference the
implementation is held to. `docs/standards/cli-command-surface.md` is the
equivalent for the CLI. Limits are in `docs/standards/api-rate-limits.md`, how a
credential is verified in `docs/architecture/auth-and-authorization.md`, the streamed
answer in `docs/architecture/chat-turn-pipeline.md` ("Stream protocol"), and webhooks,
retries and idempotency in `docs/architecture/background-work-and-events.md`.

Endpoint behaviour is owned by the route handlers under `apps/web/app/api`. Where
this file, the OpenAPI bundle and a handler disagree, the handler wins and the
other two are the bug.

## Shape

The gateway is OpenAI-compatible. Any OpenAI client works against it; only the
base URL and the credential change.

```
https://agiworkforce.com/api/llm/v1
```

Every other documented operation is under `https://agiworkforce.com/api`. The
API host `api.agiworkforce.com` is meant to answer the OpenAI-style aliases
`/v1/chat/completions`, `/v1/models`, `/v1/embeddings`, `/v1/audio/transcriptions`
and `/v1/credits/balance`, plus `/health`. The alias list is owned by
`apps/web/lib/api-host-route-contract.ts`; its release status is in
`docs/standards/api-rate-limits.md` (not yet verified against production there,
so use the complete base URL until that is recorded).

## Credentials

Three are accepted, and they are not interchangeable. The security schemes in
`apps/web/public/openapi.json` name them; each operation lists the ones it takes.

**Session token.** `Authorization: Bearer <session token>`, a Clerk session JWT or
a first-party device token. Browser requests may present the session cookie. A
session token is accepted by every operation in the bundle except the four
workspace-key routes that resolve their caller with `resolveComplianceCaller`
(audit, audit export and the two legal-hold routes, see "Workspace
administration"), which take a session cookie but refuse a bearer session token.
An API key is
rejected wherever a route does not ask for a scope (`getClerkAuthUser` throws
`ApiKeyScopeError`, `apps/web/lib/api-auth.ts`).

**API key.** `Authorization: Bearer sk_live_...` (or `sk_test_...`), issued in
the developer console at `/developers` and managed under Settings, API Keys. A
key carries scopes, and a call missing the scope an endpoint requires answers
`403` with `insufficient_scope`. The scopes are defined in
`apps/web/lib/api-key-scopes.ts`:

| Scope             | Grants                                      |
| ----------------- | ------------------------------------------- |
| `models:read`     | listing the models available to the account |
| `inference:write` | chat completions and audio transcriptions   |
| `usage:read`      | plan and managed-usage status               |

A key created with no scopes resolves to all three. That is the historical
default and it is deliberate, not an oversight: narrowing it would silently break
keys issued before scopes existed.

**Workspace API key.** `Authorization: Bearer agiadm_...`, issued in the
workspace console under Audit, Workspace API keys (`apps/web/lib/server/admin-api-keys.ts`).
It acts for the workspace rather than a person, needs an active Team or
Enterprise plan, and works only on the ten workspace administration routes
listed below, which the bundle describes. Its issuer picks its scopes and an optional expiry at issue; neither
changes afterwards. What it may do can still shrink: each call also applies the current
ceiling of the service principal the key belongs to (`verifyAdminApiKey`). A call from outside the workspace IP allow list answers `403`
`IP_NOT_ALLOWED`. Writes made with it need no CSRF token
(`apps/web/lib/server/service-principals/caller.ts`).

## Endpoints an API key can reach

These are the only routes that accept a personal API key
(`apiKeyScope` in the handlers). `apps/web/app/api/llm/v1/__tests__/developer-api-contract.test.ts`
fails when a route that asks for a scope is missing from the OpenAPI bundle. It
infers the chat gateway's scope from the text `runAuthGate(` in a handler, so it
cannot see a later call in the same handler that refuses keys (see "Long-running
turns"). It does not cover workspace keys; `apps/web/lib/server/service-principals/__tests__/openapi-coverage.test.ts`
does, by reading handler source text. It fails when a route that accepts a
workspace key is missing from the bundle or lacks the scope its handler asks for,
when a handler's permission differs from the access table, when an access-table
row has no handler behind it, when a route lists `BearerAuth` although its handler
refuses a bearer token that is not a workspace key, and when a module outside the
three key-caller modules names a key helper or imports one of them. It reads only
the forms in "Forms the workspace-key test reads" below and throws on any other
way of naming or importing a key helper, with the limits stated there.

`GET /api/llm/v1/models` also answers a request with no `Authorization` header,
with the list a signed-out visitor may see; a header that fails to authenticate
answers `401` (`handleListModels` in `apps/web/app/api/llm/v1/models/route.ts`).

| Method and path                         | Session token | API key scope     |
| --------------------------------------- | ------------- | ----------------- |
| `GET /api/llm/v1/models`                | yes           | `models:read`     |
| `POST /api/llm/v1/chat/completions`     | yes           | `inference:write` |
| `POST /api/llm/v1/audio/transcriptions` | yes           | `inference:write` |
| `POST /api/llm/v1/route/preview`        | yes           | `inference:write` |
| `GET /api/llm/v1/credits/balance`       | yes           | `usage:read`      |
| `GET /api/usage`                        | yes           | `usage:read`      |
| `GET /api/usage/history`                | yes           | `usage:read`      |
| `POST /api/usage/estimate`              | yes           | `usage:read`      |
| `GET /api/usage/limits`                 | yes           | `usage:read`      |
| `GET /api/usage/turns/{requestId}`      | yes           | `usage:read`      |
| `POST /api/llm/v1/embeddings`           | yes           | refused           |

Embeddings takes a session token only. An API key is refused there rather than
silently accepted with a narrower result.

### Long-running turns

A chat completion that pauses for an approval, for an input, or for a step on the
user's own device is resumed through its own endpoints rather than by resending
the request. All five answer a session token only. Each runs the completion's
auth gate, which admits a key with `inference:write`, but then resolves its
database scope with `getUserScopedDb(request)` and no scope, and `getClerkAuthUser`
in `apps/web/lib/api-auth.ts` refuses any personal key there with `403`. A
completion started with an API key therefore cannot be resumed with one. The
bundle still lists `ApiKeyAuth` on these five operations, which is a known defect
(`WEB-API-RESUME-REFUSES-API-KEYS-01`, read from the code; no request was sent):

| Path                                                    | Resumes                         |
| ------------------------------------------------------- | ------------------------------- |
| `POST /api/llm/v1/chat/completions/approve`             | a turn waiting on an approval   |
| `POST /api/llm/v1/chat/completions/resume-input`        | a turn waiting on user input    |
| `POST /api/llm/v1/chat/completions/resume-device`       | a turn waiting on a device step |
| `POST /api/llm/v1/chat/completions/resume-caller`       | negotiated caller-owned actions |
| `POST /api/llm/v1/chat/completions/runs/{runId}/resume` | a durable run                   |

A streamed request may negotiate `caller_tool_handoff_version`. The server retains the full tool transcript and resolves hosted siblings through their ordinary gates. A complete `caller-tools-requested` boundary contains only pending caller actions and the next event cursor. `resume-caller` accepts their exact result ids plus bounded observations, never replacement system/assistant history or hosted approvals. Its step budget is cumulative across resumes. Caller continuations share Chrome's observation-history policy: retain the latest two DOM and screenshot observation steps, replace older payloads with stubs, and preserve action receipts, ordinary attachments, system instructions and private provider context.

Durable runs are addressable in their own right under
`/api/llm/v1/chat/completions/runs`, which lists them, and
`/api/llm/v1/chat/completions/runs/{runId}`, which reads (`GET`) or cancels
(`POST`) one and carries `pause`, `resume`, `resume/stream`, `steer`,
`steer/{steerId}` (withdraw a steer) and `archive` beneath it. Apart from
`resume`, these run-management routes ask for no API key scope and are not in
the OpenAPI bundle; like `resume`, they answer a session token only.

### Other operations in the bundle (session token only)

`POST /api/voice/live/sessions` and `POST /api/voice/live/sessions/{sessionId}/close`
open and close a live voice session; `POST /api/checkout`, `POST /api/upgrade/preview`
and `POST /api/upgrade` create a checkout session and quote or apply an upgrade;
`GET /api/me` returns the current user (the handler also takes `PATCH`, which the
bundle does not describe); `GET`/`POST /api/schedules/{id}/runs` lists and starts
a scheduled task's runs; `GET /api/connectors/calls` lists recent connector calls
and `GET`/`PUT`/`DELETE /api/connectors/permissions` read, save and revoke saved
connector tool permissions. Their request and response shapes are in the bundle.

### Workspace administration (workspace API key or session token)

| Path                                                    | Methods                  | Workspace scope                              |
| ------------------------------------------------------- | ------------------------ | -------------------------------------------- |
| `/api/settings/organization/members`                    | `GET`                    | `admin.members.view`                         |
| `/api/settings/organization/members/{userId}`           | `GET`, `PATCH`, `DELETE` | `admin.members.view`, `admin.members.manage` |
| `/api/settings/organization/invitations`                | `GET`, `POST`            | `admin.members.view`, `admin.members.manage` |
| `/api/settings/organization/invitations/{invitationId}` | `DELETE`                 | `admin.members.manage`                       |
| `/api/settings/organization/usage-report`               | `GET`                    | `admin.billing.view`                         |

The scope each operation needs is its `x-agi-workspace-scope` in the bundle; the
handlers resolve the caller with `resolveWorkspaceApiCaller`. A key that lacks the
scope answers `403` and lists the scopes it carries. A revoked, expired or
unknown key answers `401`.

A workspace key also reaches these `GET` routes. Their handlers resolve the
caller with `resolveComplianceCaller`
(`apps/web/lib/server/compliance-caller.ts`) or, for service principals,
`resolveWorkspaceApiCaller`; the grants for the latter are in
`apps/web/lib/server/service-principals/route-access.ts`. The scopes are the
canonical names a key carries and a `403` lists; the handlers pass their legacy
aliases (`audit.read`, `content.govern`, `identity.read`), which resolve to them.

| Path                                                           | Methods | Workspace scope          | Also takes              |
| -------------------------------------------------------------- | ------- | ------------------------ | ----------------------- |
| `/api/settings/organization/audit`                             | `GET`   | `admin.audit.view`       | session cookie          |
| `/api/settings/organization/audit/export`                      | `GET`   | `admin.audit.view`       | session cookie          |
| `/api/settings/organization/legal-holds/{holdId}/export`       | `GET`   | `feature.content.govern` | session cookie          |
| `/api/settings/organization/legal-holds/{holdId}/preservation` | `GET`   | `feature.content.govern` | session cookie          |
| `/api/settings/organization/service-principals`                | `GET`   | `admin.identity.view`    | session token or cookie |

`resolveComplianceCaller` answers `401` to any `Bearer` token that is not a
workspace key, so the first four routes accept a workspace key or an interactive
session cookie on a request with no bearer token, never a session bearer token. The two exports stream `application/x-ndjson`: the audit
export one event per line, the legal-hold export one `{type, data}` record per
line followed by a `manifest` and a `custody` line.

`PATCH` on service principals is declared `members-only` and refuses a
workspace key whatever its scopes; the bundle does not describe that method. The
preservation route calls `resolveComplianceCaller` directly and is not in the
route-access table.

### Forms the workspace-key test reads

`openapi-coverage.test.ts` reads source text, not behaviour, so it covers the forms
below and throws on the other ways of reaching a key that it can recognise. It does not
run a handler and cannot see a key helper reached through a computed name,
`module.exports` or a module outside the web root. A new export of the three
key-caller modules below is pinned by name (`KEY_CALLER_SEAM_EXPORTS`), so a
wrapper added there fails the test until it is listed on purpose; the test cannot
tell whether a listed wrapper accepts a key, so that review is a person's.

- A route file lives under `app/api`. One outside it that names a key helper
  throws.
- Every method a key route exports (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`,
  `HEAD`; `OPTIONS` is a preflight answer and is ignored) is written as
  `export const M = withErrorHandler(fn)`, `export function M` or
  `export { fn as M }`. `export *`, a destructured export, a method assigned in
  another form, and a key helper imported under another name throw. A method the
  bundle does not describe fails the test, so a new `HEAD` or `POST` has to be
  described.
- A route that uses the access table calls `resolveWorkspaceApiCaller(request,
ROUTE, 'M')` once, inside the top-level function its method `M` runs, with
  `ROUTE` equal to the file's own `/api/...` path and `'M'` equal to the method it
  exports. A call anywhere else, a mismatched method or path, a method with no
  call, or an exported method that cannot be tied to one handler function throws,
  because the key is granted the permission of the method the literal names.
- A route that does not use the table calls `resolveComplianceCaller(request,
'<permission>', ...)` with one literal permission, never also
  `resolveWorkspaceApiCaller`, and every exported method counts as key-reachable
  at that permission. A mention that is not such a call, a second permission,
  `verifyAdminApiKey` and `isAdminApiKeyToken` throw.
- Every row of `WORKSPACE_ROUTE_ACCESS` has a handler that resolves a caller for
  it, so a row cannot outlive its route or its resolver call.
- No file imports or re-exports a route that names a key helper, by a relative or
  `@`-aliased specifier, a dynamic `import()` or `require`. A specifier the scan
  cannot resolve throws. Share a handler from a module outside both routes.
- Outside route files, only `lib/server/admin-api-keys.ts`,
  `lib/server/compliance-caller.ts` and `lib/server/service-principals/caller.ts`
  may name a key helper or import one of them. The scan covers the whole web root except
  `node_modules`, `.next`, `.turbo`, test directories, test files and `.d.ts`
  declaration files (which hold no runtime code).

## Errors

A documented operation answers an error as JSON with an `error` object, in one of two shapes.

| Family                                | Body                                                          | Code style                               | Made by                                                              |
| ------------------------------------- | ------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| The model gateway under `/api/llm/v1` | `{ "error": { "message", "type", "code" } }`, as OpenAI       | lower case, such as `insufficient_scope` | The route itself                                                     |
| Most other routes                     | `{ "error": { "code", "message", "details"? }, "requestId" }` | upper case, from the shared registry     | `handleError` in `apps/web/lib/error-handler.ts`, for a thrown error |

A gateway client must accept both: a gateway route that throws, a refused version and a rate limit
(`RATE_LIMIT_EXCEEDED`, whose extra fields are in `docs/standards/api-rate-limits.md`) come back with the
upper-case code. Examples of the first: a missing or malformed `Authorization` header is `401` with code
`invalid_api_key`, an MFA or passkey policy refusal is `403` with `mfa_required` or
`passkey_required`, and a missing scope is `403` `insufficient_scope`. A browser write that fails the
CSRF check has its own older shape, described as `WorkspaceApiError` in the bundle. Outside the bundle,
some first-party routes still answer `{ "error": "text" }` and the SCIM routes answer the error format of
the SCIM standard. A new route uses `createError`, not a shape of its own.

The bundle describes the error bodies each
operation can return, and the contract test above checks that every `4xx` or
`5xx` status a documented handler returns itself is documented.

A client acts on the HTTP status and `error.code`. The message is for a person and may be reworded at
any time. In the second shape the server replaces a message that could hold internal detail with a
general one (`safeErrorMessage`), so an unexpected failure says only that something went wrong.
Every response from a wrapped route carries `x-request-id`; quote it to support, who can find the
request in the logs. A caller may send its own well-formed `x-request-id` and it is kept.

### Error codes and classes

The registry of codes is `packages/contracts/types/src/errors.ts` (`ErrorCode`, `DenialErrorCode`,
`DomainErrorCode`), which also gives each code its HTTP status. What a client should do about a code is
in `packages/contracts/types/src/error-taxonomy.json`: every code belongs to one class, and the class
says whether a retry can help and what to offer the person. The classes:

| Class                                                                                            | A retry can help | What to offer                         |
| ------------------------------------------------------------------------------------------------ | ---------------- | ------------------------------------- |
| `authentication`                                                                                 | no               | sign in again                         |
| `authorization`                                                                                  | no               | ask for access                        |
| `policy`                                                                                         | no               | an administrator's setting            |
| `entitlement`, `quota`                                                                           | no               | another plan, or the reset            |
| `validation`                                                                                     | no               | correct the input                     |
| `unsupported`, `not_found`                                                                       | no               | choose something else                 |
| `conflict`                                                                                       | no               | reload, then try again                |
| `deleted`                                                                                        | no               | restore it                            |
| `safety`                                                                                         | no               | change the request                    |
| `billing_record`                                                                                 | no               | contact support                       |
| `rate_limit`                                                                                     | yes              | wait for the time given               |
| `provider_unavailable`, `timeout`, `network`, `storage`, `database`, `search`, `tool`, `sandbox` | yes              | try again, with a pause between tries |
| `offline`, `connector`                                                                           | yes              | reconnect                             |
| `internal`                                                                                       | yes              | try again, then support               |

A retry is safe for a read. For a write it is safe only with the same `Idempotency-Key`, because after a
`timeout` nobody knows whether the first attempt took effect.

HTTP `402` means that plan credits or a workspace spending limit are used up, so a retry does not help.
HTTP `429` has several meanings, so read the body before a retry:

| In the body                                                            | What happened                                               | What clears it                                                                                                                                   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `RATE_LIMIT_EXCEEDED`                                                  | Too many requests in a window                               | The time in `Retry-After`. Some first-party routes also use it for a daily allowance, with the reset time in `error.details`                     |
| type `rate_limit_error`, code `concurrent_turn_limit_reached`          | The plan's running answers are all in use                   | One of them ending. There is no `Retry-After` (`apps/web/app/api/llm/v1/chat/completions/lib/turn-slot.ts`)                                      |
| type `rate_limit_error`, code beginning `provider_` or the free pool's | The model provider is busy or its allowance is spent        | A later try or another model (`apps/web/app/api/llm/v1/chat/completions/lib/upstream-error-copy.ts`)                                             |
| type `insufficient_quota`, for example `project_spend_limit_reached`   | An allowance or a spending limit is used up                 | Usually only the reset or a higher limit, so a quick retry wastes the call. `usage_credits_busy` is the exception: it clears when an answer ends |
| type `rate_limit_error`, code `project_spend_limit_held`               | Running requests hold the rest of a project's monthly limit | Wait for `Retry-After`, then send again (`apps/web/lib/developer-api/project-spend.ts`)                                                          |

Six codes in the registry are listed under `unraisedCodes` in the taxonomy because no route raises them
yet (`STORAGE_ERROR`, `SEARCH_ERROR`, `TOOL_ERROR`, `CONNECTOR_ERROR`, `SANDBOX_ERROR`,
`SAFETY_BLOCKED`). Those failures arrive today as `INTERNAL_ERROR`, as `SERVICE_UNAVAILABLE` or inside
the answer; do not write a client that waits for the six. `pnpm check:error-model` fails a code without
a class and an entry in that list that has become wrong. To add a code, add it to `errors.ts` with its
status, place it in a class, and raise it through `createError` in `apps/web/lib/errors.ts`.

## What every route guarantees

Enforced by repository guards, which are ratchets: a new route must meet the
rule, and a recorded count of older exceptions may only shrink.

- **Routes are logged and errors are wrapped.** A new route imports the logger or
  wraps its handler in `withErrorHandler`, which turns a thrown error into a
  structured response. `pnpm check:route-observability` holds the count of routes that do
  neither (`scripts/.route-observability-ratchet.json`), and
  `pnpm check:raw-error-to-user` guards the user-facing half. Not every route
  file mentions `withErrorHandler`: public webhook, SCIM, OAuth callback and
  account-deletion routes are among those that do not.
- **Every route has tests and states.** `pnpm check:route-tests` holds untested
  API routes at zero, and `pnpm check:route-states` holds loading, empty and error
  states for data-fetching pages.
- **Authentication is accounted for.** `pnpm check:route-account-gate` requires
  every route that authenticates a user to reach the account and tenant gate. The
  routes that authenticate nobody, or a machine, are declared with a reason in
  `packages/contracts/types/src/route-authentication.json`.
- **Rate limits are configuration, not constants.** The current numbers and the
  headers they answer with are in `docs/standards/api-rate-limits.md`, which the
  contract test pins to `rateLimitConfigs`.
- **Model ids are never hardcoded at a call site.** A request names a model or
  `auto`; the catalogue resolves it. `AGENTS.md` section 4 owns this rule.

## Published bundle coverage

`apps/web/public/openapi.json` is OpenAPI 3.0.0 and hand-kept; no generator exists
for it. It is a curated description of the surface above, not an inventory of the
routes. Measured on 2026-12-26 by comparing its paths with the route handlers
under `apps/web/app/api` (dynamic segments normalised, `OPTIONS` ignored):

| Measure                                              | Result                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| Route handler files                                  | 662                                                                            |
| Paths in the bundle                                  | 35, each with a matching route handler                                         |
| Documented paths with no route (stale)               | none                                                                           |
| Operations documented against handler methods        | 41 of 948                                                                      |
| Documented path whose method is not described        | `PATCH /api/me`, `PATCH /api/settings/organization/service-principals`         |
| Routes an API key can reach and the bundle omits     | none                                                                           |
| Routes outside the bundle, no authentication         | 34 (for example health, the model catalogue, release feeds, retired endpoints) |
| Routes outside the bundle, machine callers           | 65 (cron, webhooks, provider callbacks)                                        |
| Routes outside the bundle, session lifecycle         | 5                                                                              |
| Routes outside the bundle, signed-in first-party use | 523                                                                            |

The counts are a dated measurement, not a guarantee. The contract test enforces
bundle coverage only for personal-key scopes it can read from the handler text;
`openapi-coverage.test.ts` (under `apps/web/lib/server/service-principals/__tests__`)
enforces it for workspace keys, from the route-access table and the handlers that
name a key helper. Whether every one of the 523 residual
routes refuses both kinds of key was not checked route by route and is unknown.
Routes outside the bundle are the first-party apps' own calls and carry no public description. Whether they
carry the compatibility promises below is not decided in a recorded decision.

## Add a route

1. Write `route.ts` under `apps/web/app/api/` with every handler wrapped in `withErrorHandler`, and a test
   beside it.
2. Identify the caller. `getUserScopedDb` gives the account and a database handle that can read only its
   rows. A route that needs no account takes a declared class in
   `packages/contracts/types/src/route-authentication.json`, with the reason.
3. For a write that a browser cookie can authorise, call `requireCsrfToken`.
4. Add a key to `rateLimitConfigs` in `apps/web/lib/rate-limit.ts` and call `withRateLimit`
   (`docs/standards/api-rate-limits.md`, "Changing a limit").
5. Take the request and response schemas from a shared contract package. A new module in
   `packages/contracts/cloud-contracts/src` is also listed in `cloudModules` of
   `scripts/check-cloud-contract-ownership.mjs`.
6. Where the route calls a model, call `buildAdultEligibilityGateResponse` before it.
7. If an API key may call it, name the scope (`apiKeyScope`) and describe the route in
   `apps/web/public/openapi.json`.
8. Run `pnpm check:route-tests`, `check:route-observability`, `check:route-account-gate`,
   `check:route-shared-contracts` and `check:error-model`.

The client side (typed client method, CLI struct and fixture) is in
`knowledge-base/40-systems/api-and-contracts.md`, "New endpoint".

## Versions

Three things look like a version. They mean different things.

| What                         | Meaning                                                                                                                                                                          | Where                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `v1` in `/api/llm/v1`        | Part of the address, kept because OpenAI clients expect it. There is no `v2`                                                                                                     | The route folder                                                                       |
| The API contract version     | A date. Our own apps send it as `x-agi-api-version`; every wrapped route answers with the current version and with the oldest one it still serves in `x-agi-api-version-minimum` | `API_CONTRACT_VERSION` in `packages/contracts/cloud-contracts/src/client-handshake.ts` |
| `info.version` in the bundle | The version of the description file. It is `1.0.0` and does not follow the contract version                                                                                      | `apps/web/public/openapi.json`                                                         |

A request that names no version is served, so an API customer needs no version header. A request that
names a version older than the minimum is refused with `CLIENT_UPDATE_REQUIRED` (426), and one that names
an unknown version with `VALIDATION_ERROR` (`assertInboundContract` in
`apps/web/lib/api-gateway-policy.ts`). Only one contract version exists today and it is also the minimum.

Not decided: what would make us open a `v2` address, and whether an API customer may one day pin a
contract version as our own apps do. Until a decision record says so, promise neither. Within `v1` the
next section is the whole promise.

## Compatibility and change

An API caller owns the function definitions in its request's `tools`, including
names such as `read_file` that a hosted tool also uses. The response returns
those calls as assistant `tool_calls` with a `tool_calls` finish reason; the
application executes them and replies with matching `tool_call_id` messages.
Streaming preserves the same ownership. Hosted tools offered by capability flags
or connected accounts remain hosted when the caller has not declared that name;
their existing permissions and approval continuations still apply.

Adding a field to a response, adding an endpoint, and accepting a new optional
request field are compatible changes and ship without ceremony. Removing an
endpoint, removing a response field, narrowing an accepted value, and tightening
a scope requirement are breaking, and go through
`docs/standards/deprecation-policy.md`.

A new route an API key may call passes `apiKeyScope` to the auth gate and is
added to `apps/web/public/openapi.json` in the same change; the contract test
fails on one that is not. A new route a workspace API key may call is granted in
`WORKSPACE_ROUTE_ACCESS` (or calls `resolveComplianceCaller` with a literal
permission), is written in one of the forms above, and is added to the bundle with
`WorkspaceApiKeyAuth` and its `x-agi-workspace-scope`; the workspace-key test fails
on one that is not.
