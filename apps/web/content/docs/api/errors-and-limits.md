---
title: Errors and limits
description: Read an API error, tell a limit that clears by itself from one that does not, retry safely and see what each status code means.
updated: 2027-01-01
---

This page covers the errors and limits of the gateway at `{{URL.gateway}}`. [Use the OpenAI SDKs](/docs/api/openai-sdks) shows the requests themselves, and the [API reference](/docs/api/reference) lists every operation.

## What an error looks like

Every error has an HTTP status and a JSON body with an `error` object:

```json
{
  "error": {
    "message": "API key does not have the required scope",
    "type": "invalid_request_error",
    "code": "insufficient_scope"
  }
}
```

- **`message`** is written for a person. Show it or log it, but do not match on its words, because they change.
- **`code`** is the value to act on. A few errors have none; use the status for those.
- **`type`** is a broad group, such as `rate_limit_error` or `insufficient_quota`. Some errors leave it out.

Some errors carry more fields, such as `resets_at`, `reset_at` or `retryable`. An error that came from the model provider carries `retryable`, which says whether the same request may work if you send it again.

Responses also carry an `x-request-id` header. Send your own `x-request-id` if you want to choose the id: use letters, digits, dots, underscores, tildes or hyphens. Keep the id in your logs and give it to support when you report a problem.

## Status codes

| Status        | What it means                                                                            | Send it again?                                 |
| ------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 400           | The request is wrong, or the model or its provider refused it.                           | No. Change the request.                        |
| 401           | The key is missing, wrong or revoked. One code means something else, see below.          | No. Fix the key.                               |
| 402           | Your plan usage, or your workspace's spending limit, is used up.                         | No. Wait for the reset or raise the limit.     |
| 403           | The key, the plan, the account or a workspace rule does not allow this.                  | No. Change what the code names.                |
| 404           | The model or the item was not found.                                                     | No. Check the id.                              |
| 409           | The request conflicts with one already sent, often a reused `Idempotency-Key`.           | Not as it is. See the idempotency codes below. |
| 413           | The body or the audio file is larger than the endpoint accepts.                          | No. Send less.                                 |
| 415           | The audio type is not supported.                                                         | No. Convert the file.                          |
| 422           | No route can serve that model for you, or the request was refused by the content policy. | No. Change the model or the content.           |
| 429           | A limit was reached. There are several kinds, see below.                                 | It depends on the code.                        |
| 451           | Not available in your country or region.                                                 | No.                                            |
| 499           | You closed the connection before the answer finished.                                    | Only if you still want the answer.             |
| 500           | Something failed on our side.                                                            | Yes, a few times, with a growing wait.         |
| 502, 503, 504 | The provider failed, was overloaded or was too slow, or part of the gateway was down.    | Yes, a few times, with a growing wait.         |

## 429: wait, or stop

A 429 does not always mean "try again in a moment". Read `error.code` first.

| Code                                                              | What happened                                                             | What to do                                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `RATE_LIMIT_EXCEEDED`                                             | Too many requests in a short time.                                        | Wait for `Retry-After`, then send it again with the same `Idempotency-Key`.              |
| `concurrent_turn_limit_reached`                                   | As many answers are already running as your plan allows at once.          | Wait until one finishes, or send fewer at the same time.                                 |
| `provider_rate_limited`                                           | The model's provider is at capacity.                                      | Wait and send it again, or use `auto`.                                                   |
| `provider_quota_exhausted`                                        | The provider's capacity for this model is used up for now.                | Use another model or `auto`.                                                             |
| `rolling_five_hour_limit_reached`, `rolling_weekly_limit_reached` | You reached a usage limit of your plan.                                   | Stop until `resets_at`.                                                                  |
| `flagship_weekly_limit_reached`                                   | You used this week's share for proprietary models.                        | Use the model in `alternative_model` when it is present, or stop until `resets_at`.      |
| `platform_daily_limit_reached`                                    | New work on your plan is paused for the rest of the day, in UTC.          | Stop until the next day.                                                                 |
| `project_spend_limit_reached`                                     | The project your key belongs to reached the monthly limit you set for it. | Stop. Raise the limit in the [developer console](/developers), or wait until `reset_at`. |
| `project_spend_limit_held`                                        | Requests still running could use the rest of that project's limit.        | Wait for `Retry-After`, then send it again.                                              |

`project_spend_limit_reached` is the one that surprises people: it has the same status as a rate limit, and no short wait clears it. Chat completions, route previews and transcriptions with a key from that project are refused until the limit is raised or the month ends.

OpenAI's libraries retry a 429 on their own a few times. That is right for a limit that clears in a moment and wasted on the others, so check the code before you add retries of your own.

## Codes you can act on

| Status | Code                                | What to do                                                                                          |
| ------ | ----------------------------------- | --------------------------------------------------------------------------------------------------- |
| 400    | `unsupported_parameter`             | The model does not take that parameter. Remove it or pick another model.                            |
| 400    | `context_length_exceeded`           | The conversation is too long for the model. Send less, or pick a model with a larger window.        |
| 400    | `content_blocked`, `content_filter` | The provider's safety system declined the request. Change what you send.                            |
| 400    | `provider_rejected_request`         | The provider did not accept the request. Remove unusual attachments or parameters.                  |
| 401    | `invalid_api_key`                   | The key is missing, wrong or revoked.                                                               |
| 401    | `provider_credentials_rejected`     | A setup problem on our side, not your key. Use another model or try later.                          |
| 402    | `insufficient_credits`              | Your plan usage is used up. `resets_at`, when present, says when it returns.                        |
| 402    | `organization_spend_cap_reached`    | Your workspace reached its monthly spending limit. An owner or administrator can raise it.          |
| 403    | `insufficient_scope`                | Create a key with the scope the endpoint names.                                                     |
| 403    | `managed_api_plan_required`         | Your plan does not include API access.                                                              |
| 403    | `ip_not_allowed`                    | Your workspace accepts requests only from listed addresses.                                         |
| 422    | `model_route_unavailable`           | The model id is unknown, or no route can serve it for you. Use an id from `GET /models`, or `auto`. |
| 422    | `content_policy_violation`          | The content is not allowed. Change it.                                                              |

New codes are added over time. When you meet one you do not know, follow its status.

## Retry safely

1. Send an `Idempotency-Key` header with each request: 8 to 128 characters, using letters, digits, dots, underscores, colons or hyphens. With an API key you can leave the header out, but then the gateway counts every retry as a new request.
2. Use the same key only to repeat the same body.
3. If the response has `Retry-After`, wait that many seconds. If it does not, wait a little longer after each failure and give up after a few tries.

If you reuse a key, one of these 409 codes tells you what became of the first request:

| Code                      | What it means                                                     | What to do                                                      |
| ------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| `idempotency_in_progress` | The first request is still running.                               | Wait for it. Do not send another.                               |
| `idempotency_replay`      | The first request already finished, or how it ended is not known. | The answer cannot be fetched again. Use a new key to ask again. |
| `idempotency_conflict`    | The key was used before with a different body.                    | Use a new key.                                                  |

So after a 429 or a 5xx, send the same key and the same body again. A request that failed is not charged while your account's [daily allowance for failed work](/docs/api/openai-sdks#retries-and-cost) lasts, and the retry runs as a new attempt. Past the allowance, a failed request can be charged for what it used, and its key then answers 409 `idempotency_replay`. A reply that does not match `response_format` (502) and an empty answer are charged like any other answer. Web searches and sandbox time that ran before the failure are charged. You can look up what the model's work cost by its key: see [Retries and cost](/docs/api/openai-sdks#retries-and-cost).

## Errors in the middle of a stream

When you stream, the status is already 200 before the model has finished. If the answer fails after that, the stream sends a chunk whose `choices[0].delta` holds `x_stream_error`, with a `message`, a `code` and `retryable`. Treat the text you already received as incomplete.

## Rate limits

Chat completions and route previews share one limit per account, which grows with your plan. The other endpoints have their own limits, and requests with an API key there are counted by IP address, so programs behind one address share them. Chat completions also have a limit per IP address. Read your limit from the response instead of writing a number into your code, because limits change.

| Header                  | What it holds                                   |
| ----------------------- | ----------------------------------------------- |
| `X-RateLimit-Limit`     | Requests allowed in the current window.         |
| `X-RateLimit-Remaining` | Requests left in it.                            |
| `X-RateLimit-Reset`     | When the window resets, as a date and time.     |
| `Retry-After`           | On a refused request, how many seconds to wait. |

The first three are on successful responses too, so you can slow down before you are refused. In rare cases they are missing; carry on as normal and rely on `Retry-After`. The [developer console](/developers) lists the starting limit of each endpoint, before your plan raises it.

Rate limits count requests. They are separate from your plan usage, which counts what the answers cost.

## What can change

These can change without notice, so do not depend on them:

- the wording of `message`
- new codes, new fields in a response and new headers
- the size of a limit

`GET /models` gives each model a `deprecation_date`. It is `null` until a retirement is scheduled. If you send a fixed model id, check that date from time to time.

## When you ask for help

[Contact support](/support) with the `x-request-id`, the time, the endpoint, the status and the `code`. Never send your API key.
