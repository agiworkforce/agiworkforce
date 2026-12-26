---
title: API reference
description: Every endpoint in the published OpenAPI bundle, grouped by area, with the credential each one accepts.
updated: 2026-12-26
---

This reference is generated from the published [OpenAPI bundle](/openapi.json), so it always matches what the API declares. Each group below has its own page with parameters, request bodies and responses.

## Base URLs

All operations are under:

```text
{{URL.api}}
```

The OpenAI-compatible operations are under `{{URL.gateway}}`. The `api.agiworkforce.com` host also answers the OpenAI-style paths `/v1/chat/completions`, `/v1/models`, `/v1/embeddings`, `/v1/audio/transcriptions` and `/v1/credits/balance`.

## Credentials

Three kinds of credential exist, and they are not interchangeable. Every operation says which ones it accepts.

| Credential        | Looks like     | Where you get it                     | Used for                                                   |
| ----------------- | -------------- | ------------------------------------ | ---------------------------------------------------------- |
| AGI API key       | `sk_live_…`    | The [developer console](/developers) | Your own programs. Carries the scopes you chose.           |
| Workspace API key | `agiadm_…`     | The workspace console, under Audit   | Workspace administration on Team and Enterprise plans.     |
| Session token     | A bearer token | Signing in to an app                 | The apps themselves. Accepted where an operation lists it. |

Send any of them as `Authorization: Bearer <credential>`. A call without the scope an operation needs answers 403. [Errors and limits](/docs/api/errors-and-limits) explains the statuses, which requests to send again and the rate-limit headers.
