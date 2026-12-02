import os
import sys

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
# "auto" lets the gateway pick a model for each request. Set AGI_MODEL to pin one.
model = os.environ.get("AGI_MODEL") or "auto"

client = OpenAI(base_url=base_url, api_key=api_key)

messages = [
    {"role": "system", "content": "You are a concise assistant. Answer in one or two sentences."},
    {"role": "user", "content": "Why is the sky blue?"},
]

first = client.chat.completions.create(model=model, messages=messages, max_tokens=200)
first_reply = first.choices[0].message.content or ""
print("Assistant:", first_reply)
print("Finish reason:", first.choices[0].finish_reason)
usage = first.usage
print(f"Tokens: {usage.prompt_tokens} in, {usage.completion_tokens} out, {usage.total_tokens} total")

# The API keeps no conversation. To continue, send the whole history back.
messages.append({"role": "assistant", "content": first_reply})
messages.append({"role": "user", "content": "Now say it for a five year old."})

second = client.chat.completions.create(model=model, messages=messages, max_tokens=200)
second_reply = second.choices[0].message.content or ""
print("\nAssistant:", second_reply)

# The gateway adds an `x_agi_workforce` object that says who served the turn.
meta = (second.model_extra or {}).get("x_agi_workforce") or {}
print("\nServed by provider:", meta.get("provider"))

if not first_reply or not second_reply:
    sys.exit("The gateway returned an empty reply.")
