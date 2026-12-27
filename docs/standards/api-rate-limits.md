# Developer API rate limits

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

How often a caller may use the developer API, how the limit grows with a plan, and
what a refused request looks like. How much a caller may spend is a different
question, owned by `docs/architecture/credits.md` and
`docs/architecture/billing-and-pricing.md`.

Every number below is read from `apps/web/lib/rate-limit.ts` (`rateLimitConfigs`)
and pinned by
`apps/web/app/api/llm/v1/__tests__/developer-api-contract.test.ts`, so the table
cannot drift from the limiter without a red test. That test pins the numbers, the
window and the outage column; it does not read the text around them.

## Base URLs

```
https://agiworkforce.com/api/llm/v1
```

The complete first-party API uses the base above. The checked-in deployment
contract also exposes these OpenAI-compatible aliases at
`https://api.agiworkforce.com`: `/v1/models`, `/v1/chat/completions`,
`/v1/embeddings`, `/v1/audio/transcriptions`, and `/v1/credits/balance`.

Those aliases are owned by `apps/web/lib/api-host-route-contract.ts`; both
Next's host rewrite table and Proxy's pass-through decision consume that same
list. The prior `vercel.json` copy was removed because Vercel ignored it for
this Next.js project. No live authenticated request to the API hostname is recorded
(checked 2026-12-26), so it is not release-verified; use the complete base URL above
until one is.

## Limits

These are base values. "Plans" below says which of them grow.

| Endpoint                          | Limit    | Window | Bucket                        | Redis outage |
| --------------------------------- | -------- | ------ | ----------------------------- | ------------ |
| `GET /models`                     | 100 req  | 1 min  | caller (see _Buckets_)        | fail open    |
| `GET /credits/balance`            | 60 req   | 1 min  | caller                        | fail open    |
| `POST /audio/transcriptions`      | 20 req   | 1 min  | caller                        | fail closed  |
| `POST /chat/completions` (per IP) | 1500 req | 1 min  | caller, before authentication | fail closed  |
| `POST /chat/completions`          | 30 req   | 1 min  | authenticated user            | fail closed  |
| `POST /embeddings`                | 60 req   | 1 min  | caller                        | fail open    |

`/chat/completions` is metered twice: a broad ceiling before the credential is
checked, then the ceiling per account after it verifies. The first one is named
"per IP" because that is the bucket of an API key or a caller we cannot identify; a
valid session token is counted there under its own account.

Two rows share their count with other calls of the same bucket: `GET /models` uses the
limit named `default`, and `POST /embeddings` uses `chat-conversation`, which our own apps
also spend on conversations, schedules and other everyday calls.

"Fail closed" means the limiter refuses the request with `429` when Redis is
unavailable in production, because in-memory counting is per-function-instance
and therefore no limit at all on a serverless deploy. "Fail open" endpoints are
served instead: uncounted when the store does not answer, and counted by each server
instance for itself when no store is configured. An operator can override the choice for every endpoint
with `AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY` (`apps/web/lib/redis-outage-policy.ts`).
One case is different: when the shared store answers that its own quota is used up,
each server instance counts for itself until the store recovers, and responses carry
`X-RateLimit-Degraded: shared-store-quota`.

## Buckets

The bucket is the authenticated user (`user:<id>`) only when the request carries
a credential the limiter can verify **locally**, a Clerk session JWT or a
first-party device token. An AGI API key (`sk_live_…` / `sk_test_…`) is opaque to
the limiter, so those requests fall back to the client IP.

Two consequences worth planning around:

- API-key traffic from one egress IP (a serverless deploy, an office NAT) shares
  a single bucket, so the effective per-key limit is lower than the table.
- `/chat/completions` passes an explicit `user:<id>` identifier after
  authentication, so that one endpoint is per-user for every credential type.

## Plans

Some limits grow with the caller's plan. `resolveTierRateLimit` multiplies the base
value by the number of turns the plan may run at once
(`BILLING_PLAN_PRODUCT_LIMITS.maxConcurrentTurns` in
`packages/contracts/types/src/billing-catalog.ts`), for the limits named in
`TIER_SCALED_KEYS`. A plan whose catalog entry sets no ceiling counts as the highest
ceiling any plan has. The three developer endpoints concerned are:

| Endpoint            | Session or device token | API key                                  |
| ------------------- | ----------------------- | ---------------------------------------- |
| Chat completions    | grows with the plan     | grows with the plan of the key's account |
| Embeddings          | grows with the plan     | not accepted                             |
| Audio transcription | grows with the plan     | base value, counted by network address   |

The reason for the difference is the bucket. Chat completions limits after it knows
the account and passes the plan itself. The other two pass no account, so the limiter
looks the plan up only when the credential itself names a user
(`resolveCallerPlanTier`), which an API key does not. `GET /models`,
`GET /credits/balance` and the ceiling before authentication stay at the base for
everyone.

For those two the lookup is cached for a short time (`PLAN_TIER_CACHE_TTL_MS`), so a
change of plan reaches the limit a little later. If the plan cannot be read, the base value applies: a failed
lookup never raises a limit and never refuses a request by itself.

## Being rate limited

A refused request returns `429` with:

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests. Please wait before trying again.",
    "reason": "rate_limit:llm-completion",
    "appeal_path": "/support",
    "retry_after_seconds": 41,
    "reset_at": "2026-08-09T12:34:56.000Z"
  },
  "rateLimit": {
    "limit": 30,
    "remaining": 0,
    "reset": "2026-08-09T12:34:56.000Z",
    "reset_at": "2026-08-09T12:34:56.000Z",
    "retry_after_seconds": 41
  }
}
```

`reason` names the limit that refused, and `appeal_path` is where a person who thinks
the refusal is wrong can write. The example shows the base value; on a plan that raises
the limit, `rateLimit.limit` is the raised one.

Headers on that response: `Retry-After` (seconds), plus `X-RateLimit-Limit`,
`X-RateLimit-Remaining` and `X-RateLimit-Reset` when the request was counted.
A response refused because the limiter itself was unavailable carries
`Retry-After: 60` instead, and `X-RateLimit-Error: rate-limiter-unavailable` when no
shared store is configured.

`POST /embeddings` builds its refusal again and drops all
of these headers, `Retry-After` included, so a client there reads
`retry_after_seconds` in the body. That is a defect, not a rule
(`WEB-API-REFUSAL-NO-RETRY-AFTER-01`).

A client should wait for the time given, add a small random delay so that many clients
do not return at the same instant, and send the same `Idempotency-Key` again. Not every
`429` is this one: a spent allowance, a full set of running answers and a busy model
provider also answer `429`, with other codes and other remedies ("Error codes and classes" in `docs/standards/http-api-surface.md`).

## Reading your remaining budget

Every admitted response from the endpoints above carries
`X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` for the
bucket that admitted it, whenever the request was counted. Read the limit from there
instead of assuming a number. On
`/chat/completions` they describe the per-user bucket, the tighter of the two.
Slow down as `X-RateLimit-Remaining` approaches zero, and back off on
`Retry-After` once refused. `withAdmittedRateLimitHeaders`
(`apps/web/lib/rate-limit-headers.ts`) attaches them.

## Related quotas

Rate limits bound request frequency only. They are not the spend ceiling.
Managed usage is metered separately. A spent allowance answers `402` (plan credits, the
workspace limits) or `429` (the five-hour, weekly, proprietary-model, platform-daily and project
limits), with the type `insufficient_quota` except for the held project limit below; `reservationError` in
`apps/web/lib/services/managed-usage-request-service.ts` holds the codes and
`apps/web/content/docs/api/errors-and-limits.md` explains them to callers. Concurrent managed turns
are capped per plan by
`BILLING_PLAN_PRODUCT_LIMITS.maxConcurrentTurns`
(`packages/contracts/types/src/billing-catalog.ts`). `GET /credits/balance`
reports the usage percentage and reset instant for the calling account.

A developer project can also have its own monthly limit, counted in UTC months. It counts what the project's keys spent in
credits, with the searches and sandboxes their requests started. Usage that a plan pays for has no amount in credits and does
not count (`readDeveloperProjectSpend` in `apps/web/lib/services/developer-usage-service.ts`). Two refusals follow from it,
both with `429` (`apps/web/lib/developer-api/project-spend.ts`):

- `project_spend_limit_reached`: the limit is spent. The type is `insufficient_quota`. Stop until `reset_at`, or until the
  limit is raised. The answer carries no `Retry-After` (`WEB-API-REFUSAL-NO-RETRY-AFTER-01`).
- `project_spend_limit_held`: requests still running hold the rest of the limit. The type is `rate_limit_error`. Wait for
  `Retry-After`, then send the request again. When one of them ends in that same moment, the answer can have the type
  `insufficient_quota` and no `Retry-After`, so go by the code.

The limit is checked before a request starts and once more when its cost is reserved, so requests sent together cannot all pass
on the same total. That second check, and the count of searches and sandboxes, need migration 0497, which production does not
have yet.

## Changing a limit

1. Change the number in `rateLimitConfigs`, never at the route. A limit that should
   grow with the plan also goes into `TIER_SCALED_KEYS`.
2. Change the table above in the same commit; the contract test names the difference.
3. `docs/standards/deprecation-policy.md` does not name rate limits, but it judges a change by what a
   caller observes. Before lowering a published limit, decide and record whether customers get notice.
4. `AGI_RATE_LIMIT_SCALE` widens every limit for a test run and is ignored in
   production.

Tests: `apps/web/lib/__tests__/rate-limit.test.ts` for scaling, buckets and outages, and
the contract test above for the published numbers.
