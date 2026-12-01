# Usage and cost

Reads how much of your plan is used, estimates the cost of a request before sending it, sends the request with an `Idempotency-Key`, and looks up what it settled at.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 08-usage-and-cost/main.ts
.venv/bin/python 08-usage-and-cost/main.py
```

Run both from the cookbook folder.

## What to know

- The key needs the `usage:read` scope for the balance, the estimate and the settled cost.
- Costs are in credits, the unit your plan uses. The estimate is a range, not a bill: the low end counts the input alone and the high end adds `max_tokens`.
- The `Idempotency-Key` names the request. A retry that reuses the key is counted once, and the key is how you look the request up afterwards.
- `X-Quota-Warning` appears only when a request takes your account to 80 percent or more of a usage window.
- The OpenAI library has no method for these endpoints, so the recipe calls them through the same client. They sit beside `/llm/v1`, not under it, so the client is pointed one level up.
- The estimate needs `AGI_MODEL` set to a real model id. It answers 400 to `auto`, so the recipe skips it when `AGI_MODEL` is empty.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
Used so far (%): 3.6
Usage remaining: True
Estimate: input tokens 8 | credits {'min': 0.01, 'max': 0.02}
Assistant: Three rivers in Europe are:

1. **Danube**
2. **Rhine**
3. **Volga**
X-Quota-Warning: none
Settled: {'requestId': '<id>', 'status': 'settled', 'credits': 0.0042}
```
