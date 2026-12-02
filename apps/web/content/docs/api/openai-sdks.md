---
title: Use the OpenAI SDKs
description: Call the gateway with OpenAI's official Python and TypeScript libraries, choose Auto or a model, stream replies and track what each request cost.
updated: 2026-12-01
---

The {{NAME.company}} gateway speaks the OpenAI chat completions format. There is no separate SDK: OpenAI's official libraries are the client. Point them at the gateway, use an {{NAME.company}} API key, and every model your plan includes is one request away.

## Before you start

1. Make sure your plan includes API access. API keys come with {{PLANS.managed_api}}. On other plans the developer console issues no keys.
2. Create a key in the [developer console](/developers). Pick only the scopes you need: `models:read` for the model list, `inference:write` for chat, transcription and route preview, `usage:read` for balances and costs.
3. Keep the key out of your code. The examples read it from an environment variable.

The base URL is:

```text
{{URL.gateway}}
```

## Your first request

```bash sample=hero/curl

```

The same request with the libraries:

```python sample=hero/Python

```

```typescript sample=hero/TypeScript

```

## Configure the client once

Both libraries read `OPENAI_BASE_URL` and `OPENAI_API_KEY` when you do not pass a base URL and key. Set them to the gateway and your {{NAME.company}} key, and the rest of your code can stay as it is. This example lists models, streams a reply and transcribes audio:

```python sample=sdk/Python

```

```typescript sample=sdk/TypeScript

```

## Auto or a named model

- `model: "auto"` lets Auto choose a model for each request under your plan and workspace rules. See [Models and Auto](/docs/models/auto-routing).
- A model id from `GET /models` pins that model until you change it.
- With `auto`, `routing_profile` can ask for `speed`, `quality` or `cost`. Your plan's limits still apply.

To see what Auto would pick for a kind of task without running anything:

```bash sample=http/Route preview

```

## What is supported

The gateway serves chat completions, the model list, audio transcriptions, embeddings and route preview. Embeddings take a session token, not an API key.

In chat completions, the model receives `messages`, `temperature`, `max_tokens` or `max_completion_tokens`, and `tools` with `tool_choice`. `response_format` with `json_object` or `json_schema` is enforced when `stream` is false.

`top_p`, `stop`, `seed`, the penalties, `logit_bias` and `user` reach models that accept them. When the chosen model does not, the request answers 400 `unsupported_parameter` and names the parameter, rather than ignoring it. `n` above 1 is always refused: send one request per completion.

There is no Responses, Assistants, Batch, Files, Images or fine-tuning endpoint.

## Retries and cost

Send an `Idempotency-Key` header with each request. A retry with the same key and the same body is counted once, and the key lets you look up what the request cost afterwards. In Python pass it in `extra_headers`; in TypeScript, in the request options' `headers`.

```bash sample=http/Settled cost

```

You can also estimate a request before sending it, and read your balance. The estimate needs a model id from `GET /models`: `auto` is not a model id, so it answers 400.

```bash sample=http/Estimate

```

```bash sample=http/Credit balance

```

## Errors you will see

| Status | Code                        | What to do                                                                                          |
| ------ | --------------------------- | --------------------------------------------------------------------------------------------------- |
| 401    |                             | The key is missing, wrong or revoked.                                                               |
| 403    | `insufficient_scope`        | Create a key with the scope the endpoint names.                                                     |
| 400    | `unsupported_parameter`     | The model does not take that parameter. Remove it or pick another model.                            |
| 403    | `managed_api_plan_required` | Your plan does not include API access.                                                              |
| 422    | `model_route_unavailable`   | The model id is unknown, or no route can serve it for you. Use an id from `GET /models`, or `auto`. |
| 429    |                             | You hit a rate limit. Wait for `Retry-After` and retry with the same `Idempotency-Key`.             |

Chat completions are limited per account, and that limit grows with your plan. Other endpoints have their own limits. The `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers on a limited response tell you where you stand, so read the limit from them rather than assuming one.

## Next

- [API reference](/docs/api/reference) for every endpoint, parameter and response.
- [Build agents with the API](/docs/playbooks/building-agents) for tools, hosted search and approvals.
- [Webhooks](/api-docs#webhooks) for events about your keys.
