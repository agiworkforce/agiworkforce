import os
import sys
import time

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
model = os.environ.get("AGI_MODEL") or "auto"

client = OpenAI(base_url=base_url, api_key=api_key)

started = time.monotonic()
first_token_at = None
text = ""
finish_reason = None

stream = client.chat.completions.create(
    model=model,
    messages=[{"role": "user", "content": "Write a four line poem about a lighthouse."}],
    max_tokens=200,
    stream=True,
)

# Each chunk is a `chat.completion.chunk`. The text is in `choices[0].delta.content`.
# Some chunks carry no choices at all, so check before you read one.
for chunk in stream:
    if not chunk.choices:
        continue
    choice = chunk.choices[0]
    piece = choice.delta.content or ""
    if piece and first_token_at is None:
        first_token_at = time.monotonic()
    text += piece
    print(piece, end="", flush=True)
    if choice.finish_reason:
        finish_reason = choice.finish_reason

print("\n")
print("Time to first token (ms):", "none" if first_token_at is None else round((first_token_at - started) * 1000))
print("Total time (ms):", round((time.monotonic() - started) * 1000))
print("Finish reason:", finish_reason)

if not text.strip():
    sys.exit("The stream ended with no text.")
