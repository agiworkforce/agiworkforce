import os
import sys

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
# Needed only for the "named model" step. Pick an id from GET /models (recipe 03).
named_model = os.environ.get("AGI_MODEL")

client = OpenAI(base_url=base_url, api_key=api_key)


def ask(label, model, **extra):
    # Fields the OpenAI library does not know go in extra_body.
    response = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": "In one sentence, what is a hash map?"}],
        max_tokens=120,
        extra_body=extra or None,
    )
    served = (response.model_extra or {}).get("x_agi_workforce") or {}
    resolved = (served.get("routing") or {}).get("resolved_model")
    print(f'{label}: asked for "{model}", served by {served.get("provider")} as {resolved}')
    return response


# 1. Auto. The gateway picks a model for each request.
ask("auto", "auto")

# 2. Auto with a routing profile: speed, quality or cost. "auto" leaves it to the gateway.
for profile in ["speed", "quality", "cost"]:
    ask(f"auto + {profile}", "auto", routing_profile=profile)

# 3. A named model. The profile is ignored, and the gateway serves the model you asked for.
if named_model:
    response = ask("named", named_model)
    if not response.choices[0].message.content:
        sys.exit("Empty reply.")
else:
    print("named: skipped, set AGI_MODEL to try a named model.")

# 4. Preview the route Auto would take, without running anything.
preview = client.post(
    "/route/preview", body={"selection": "auto", "taskType": "general"}, cast_to=object
)
print("\nroute preview: candidates", len(preview["candidates"]))
print("route preview: Auto would choose", preview["selected"]["modelKey"], "from", preview["selected"]["provider"])
print("route preview: live request executed?", preview["liveRequestExecuted"])
if preview["liveRequestExecuted"] is not False:
    sys.exit("A preview must not run a request.")
