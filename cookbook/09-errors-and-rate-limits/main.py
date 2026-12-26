import os
import sys
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

import openai
from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
model = os.environ.get("AGI_MODEL") or "auto"
# Optional: a key created with only the models:read scope, to see a 403.
narrow_key = os.environ.get("AGI_API_KEY_MODELS_ONLY")

# max_retries=0 shows you every error. The library retries 429 and 5xx twice by default,
# which is right for production and hides the error while you learn.
client = OpenAI(base_url=base_url, api_key=api_key, max_retries=0)

hello = [{"role": "user", "content": "Say hi in three words."}]


def describe(error):
    """One place to turn any failure into a line you can log."""
    if isinstance(error, openai.APIStatusError):
        return f"status {error.status_code}, code {error.code or 'none'}: {error.message}"
    return str(error)


def expect_error(label, status, run):
    try:
        run()
    except openai.APIStatusError as error:
        if error.status_code == status:
            print(f"{label}: {describe(error)}")
            return
        raise
    sys.exit(f"{label}: expected status {status}, but the call worked.")


# 400: the request is wrong. Fix it, do not retry. Here n=2 is refused because each request returns one answer.
expect_error("bad parameter", 400, lambda: client.chat.completions.create(model=model, messages=hello, n=2))

# 422: a model id the gateway cannot serve. Check the id against recipe 03.
expect_error(
    "unknown model", 422, lambda: client.chat.completions.create(model="no-such-model", messages=hello)
)

# 401: the key is missing, wrong or revoked.
wrong_key = OpenAI(base_url=base_url, api_key="sk_live_not_a_real_key_0123456789", max_retries=0)
expect_error("wrong key", 401, lambda: wrong_key.chat.completions.create(model=model, messages=hello))

# 403: the key is real but lacks the scope this call needs (inference:write).
if narrow_key:
    narrow = OpenAI(base_url=base_url, api_key=narrow_key, max_retries=0)
    expect_error("missing scope", 403, lambda: narrow.chat.completions.create(model=model, messages=hello))
else:
    print("missing scope: skipped, set AGI_API_KEY_MODELS_ONLY to see a 403.")

# 402 means managed usage is used up, and the error carries `resets_at`. 5xx means the gateway or the
# model provider failed. The library raises APIStatusError for 402, InternalServerError for 5xx.

# 429: too many requests. The route preview shares the chat limit and calls no model, so it is a
# free way to reach the limit. Send batches of 20 until one is refused. The limit depends on your plan.
def preview(_):
    try:
        client.post("/route/preview", body={"selection": "auto", "taskType": "general"}, cast_to=object)
        return "ok"
    except openai.RateLimitError as error:
        return error


limited = []
sent = 0
with ThreadPoolExecutor(max_workers=20) as pool:
    while not limited and sent < 400:
        results = list(pool.map(preview, range(20)))
        sent += len(results)
        limited.extend(r for r in results if r != "ok")
print(f"sent {sent} requests: {sent - len(limited)} ok, {len(limited)} rate limited")
if not limited:
    sys.exit("No 429 after 400 requests. Is the limit switched off?")
first = limited[0]
print("429 Retry-After (seconds):", first.response.headers.get("retry-after"))
print("429 X-RateLimit-Remaining:", first.response.headers.get("x-ratelimit-remaining"))
print("429 body code:", first.code)


def with_retry(run, attempts=4):
    """The right reaction to a 429 or a 5xx: wait for Retry-After, then try again with the same Idempotency-Key."""
    for attempt in range(1, attempts + 1):
        try:
            return run()
        except (openai.RateLimitError, openai.InternalServerError) as error:
            if attempt == attempts:
                raise
            header = error.response.headers.get("retry-after")
            seconds = float(header) if header and float(header) > 0 else 2**attempt
            print(f"attempt {attempt} failed ({describe(error)}). Waiting {seconds:g}s.")
            time.sleep(seconds)


key = str(uuid.uuid4())
reply = with_retry(
    lambda: client.chat.completions.create(
        model=model, messages=hello, max_tokens=30, extra_headers={"Idempotency-Key": key}
    )
)
print("after the limit cleared:", reply.choices[0].message.content)
