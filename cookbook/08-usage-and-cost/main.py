import os
import sys
import time
import uuid

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
# The estimate needs a real model id, not "auto". Pick one from recipe 03.
named_model = os.environ.get("AGI_MODEL")
model = named_model or "auto"

client = OpenAI(base_url=base_url, api_key=api_key)
# The usage endpoints live one level up from /llm/v1, on the same host. The same key works there.
usage = client.with_options(base_url=base_url.rstrip("/").removesuffix("/llm/v1"))

body = {
    "model": model,
    "messages": [{"role": "user", "content": "Name three rivers in Europe."}],
    "max_tokens": 100,
}

# 1. How much of the plan is used. Needs the usage:read scope.
balance = client.get("/credits/balance", cast_to=object)
print("Used so far (%):", balance["credits"]["usage_percentage"])
print("Usage remaining:", balance["credits"]["has_usage_remaining"])

# 2. What this request would cost, before you send it. No model call, no charge.
if named_model:
    estimate = usage.post("/usage/estimate", body=body, cast_to=object)
    print("Estimate: input tokens", estimate["input_tokens"], "| credits", estimate["credits"])
else:
    print('Estimate: skipped, set AGI_MODEL to a model id. It does not accept "auto".')

# 3. Send it with your own Idempotency-Key. The key is the request's name for the rest of this recipe.
idempotency_key = str(uuid.uuid4())
raw = client.chat.completions.with_raw_response.create(
    **body, extra_headers={"Idempotency-Key": idempotency_key}
)
completion = raw.parse()
print("Assistant:", completion.choices[0].message.content)
# Present only when this request took the account to 80% of a usage window or more.
print("X-Quota-Warning:", raw.headers.get("x-quota-warning") or "none")

# 4. Look up what it settled at. It reads "pending" for a moment, so poll.
# `funding` says who paid: "plan" (then credits is 0, and planSharePercent, when present, is the
# share of the plan's week) or "credits" (then credits is the cost).
settled = None
for _ in range(10):
    settled = usage.get(f"/usage/turns/{idempotency_key}", cast_to=object)
    if settled["status"] == "settled":
        break
    time.sleep(1)
print("Settled:", settled)
if not settled or settled["status"] != "settled":
    sys.exit("The request never settled.")
