import json
import os
import sys

import openai
from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
model = os.environ.get("AGI_MODEL") or "auto"

client = OpenAI(base_url=base_url, api_key=api_key)

note = "Maria Lopez, 34, is a nurse in Austin and speaks Spanish and English."

# 1. json_object: the reply is a single valid JSON object. You choose the keys in the prompt.
loose = client.chat.completions.create(
    model=model,
    messages=[
        {
            "role": "user",
            "content": f"Extract name, age, job, city and languages from this note as JSON.\n\n{note}",
        }
    ],
    response_format={"type": "json_object"},
    max_tokens=300,
)
print("json_object:", json.loads(loose.choices[0].message.content))

# 2. json_schema: the gateway checks the reply against your schema before it returns it.
schema = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "age": {"type": "integer", "minimum": 0},
        "job": {"type": "string"},
        "city": {"type": "string"},
        "languages": {"type": "array", "items": {"type": "string"}, "minItems": 1},
    },
    "required": ["name", "age", "job", "city", "languages"],
    "additionalProperties": False,
}

try:
    strict = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": f"Extract the person from this note.\n\n{note}"}],
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "person", "schema": schema, "strict": True},
        },
        max_tokens=300,
    )
    person = json.loads(strict.choices[0].message.content)
    print("json_schema:", person)
    if not isinstance(person["age"], int) or not person["languages"]:
        sys.exit("The reply broke the schema.")
except openai.APIStatusError as error:
    # A reply that cannot satisfy the schema answers 502 json_schema_not_satisfied.
    # A model without structured output answers 400 model_no_structured_output.
    print(f"The gateway refused: {error.status_code} {error.code or ''} {error.message}")
    raise

# 3. Both modes need a buffered reply. Asking for a stream is refused.
try:
    client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": 'Reply with {"ok": true}'}],
        response_format={"type": "json_object"},
        stream=True,
    )
    sys.exit("Expected the gateway to refuse a streamed JSON request.")
except openai.APIStatusError as error:
    print(f"stream with json_object: {error.status_code} {error.message}")
