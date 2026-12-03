import os
import sys

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")

client = OpenAI(base_url=base_url, api_key=api_key)

# The OpenAI SDK's models.list() drops the gateway's extra fields, so read the raw JSON.
listing = client.get("/models", cast_to=object)
models = listing["data"]

print(f"{len(models)} models are available to this key.\n")

with_tools = [m for m in models if m["capabilities"].get("function_calling") is True]
with_json = [m for m in models if m["capabilities"].get("structured_output") is True]
with_images = [m for m in models if m["capabilities"].get("image_input") is True]
print("Accept tool calls:", len(with_tools))
print("Support structured output:", len(with_json))
print("Accept image input:", len(with_images))

print("\nFirst five models:")
for m in models[:5]:
    print(
        f"- {m['id']} | provider {m['owned_by']} | plan {m['tier']} | "
        f"context {m['context_window']} | max output {m['max_output']}"
    )

# Each model lists the optional sampling parameters it accepts. Sending one it does not accept
# answers 400 unsupported_parameter, so check this list first.
if models:
    print(f"\nOptional parameters {models[0]['id']} accepts:", models[0].get("request_parameters", []))

meta = listing.get("x_agi_workforce") or {}
print("\nAuto modes you can send as the model:", meta.get("allowed_auto_modes"))
print("Routing profiles for Auto:", [p["id"] for p in meta.get("routing_profiles", [])])

if not models:
    sys.exit("The gateway listed no models.")
