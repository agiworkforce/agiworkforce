# Errors and rate limits

Triggers a 400, a 401 and a 403 on purpose, shows how to read each error, then sends a burst to reach a real 429 and retries correctly after it.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 09-errors-and-rate-limits/main.ts
.venv/bin/python 09-errors-and-rate-limits/main.py
```

Run both from the cookbook folder.

## What to know

- The library throws a typed error for each status. Read `status`, `code` and `message`. Do not retry a 400, 401 or 403. Retry a 429 and a 5xx.
- On a 429 or a 5xx wait for `Retry-After`, or a few seconds when there is none, then retry with the same `Idempotency-Key` and the same body. The model's work on a request that failed is not charged, so you pay for one answer. Web searches and sandbox time that ran before the failure are charged, and a retry can run them again.
- A 409 `idempotency_replay` means the first attempt finished and only its response was lost. You are not charged twice, but the answer cannot be fetched again. Send a new key to ask again.
- The rate limit depends on your plan. Read `X-RateLimit-Limit` and `X-RateLimit-Remaining` on any response to see yours.
- The burst uses the route preview, which shares the chat limit and calls no model, so reaching the limit costs nothing. This step can take up to a minute while the limit clears.
- A 402 means your managed usage is used up. The error has `resets_at`, and sometimes `alternative_model`.
- The recipe turns the library's own retries off (`max_retries=0`) so you see every error. Leave them on in production.
- Set `AGI_API_KEY_MODELS_ONLY` to a key created with only the `models:read` scope to see the 403.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
bad parameter: status 400, code unsupported_parameter: Error code: 400 - This API returns one completion per request. Send one request for each completion instead.
unknown model: status 422, code model_route_unavailable: Error code: 422 - The selected model is not available for this task in Managed Web chat.
wrong key: status 401, code invalid_api_key: Error code: 401 - Invalid authentication token
missing scope: status 403, code insufficient_scope: Error code: 403 - API key does not have the required scope
sent 100 requests: 87 ok, 13 rate limited
429 Retry-After (seconds): 60
429 X-RateLimit-Remaining: 0
429 body code: RATE_LIMIT_EXCEEDED
attempt 1 failed (status 429, code RATE_LIMIT_EXCEEDED: Error code: 429 - Too many requests. Please wait before trying again.). Waiting 60s.
after the limit cleared: Hello, lovely human!
```
