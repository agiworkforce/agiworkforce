---
title: Build agents with the API
description: Two ways to build an agent on the gateway, with your own tool loop or with hosted tools, and how to handle approvals and structured output.
updated: 2026-12-26
---

An agent is a model in a loop: it decides on an action, the action runs, the result goes back to the model, and the loop repeats until the job is done. The gateway supports two ways to build one. Start with the first unless you need what the second adds.

Both use the chat completions endpoint and the OpenAI libraries. Set them up first with [Use the OpenAI SDKs](/docs/api/openai-sdks).

## Pattern 1: your own tools, your own loop

You describe functions in `tools`. When the model wants one, the reply carries `tool_calls` instead of text. Your code runs the function and sends the result back as a message with the role `tool` and the matching `tool_call_id`. You own every action, so you decide what is safe.

```python
import json, os
from openai import OpenAI

client = OpenAI(base_url=os.environ["AGI_BASE_URL"], api_key=os.environ["AGI_API_KEY"])

tools = [{
    "type": "function",
    "function": {
        "name": "get_order",
        "description": "Look up an order by its id.",
        "parameters": {
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
        },
    },
}]

def get_order(order_id: str) -> dict:
    return {"order_id": order_id, "status": "shipped"}

messages = [{"role": "user", "content": "Where is order 1042?"}]
for _ in range(10):
    reply = client.chat.completions.create(model="auto", messages=messages, tools=tools)
    message = reply.choices[0].message
    messages.append(message)
    if not message.tool_calls:
        print(message.content)
        break
    for call in message.tool_calls:
        result = get_order(**json.loads(call.function.arguments))
        messages.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(result)})
```

Set `AGI_BASE_URL` to `{{URL.gateway}}`. Keep the loop bounded, as here, so a confused model cannot run forever.

Functions you declare always belong to your program, even when a name matches one of the hosted tools below.

## Pattern 2: hosted tools

Some tools run on {{NAME.company}} servers, so you do not write them. Turn them on per request:

| Field                     | What the model can do                                              |
| ------------------------- | ------------------------------------------------------------------ |
| `web_search`              | Search the web and cite what it found.                             |
| `web_fetch`               | Open a page or document named in the conversation and read it.     |
| `code_execution`          | Run code in an isolated sandbox.                                   |
| `office_creation`         | Create a downloadable `docx`, `pptx`, `xlsx`, `pdf` or `csv` file. |
| `research`                | Plan, search and read many sources, then write a cited report.     |
| `skill_name`              | Run the turn with one of your account's skills.                    |
| `connector_tools_enabled` | Use the apps connected to your account. Off unless you set `true`. |

On a streamed request, the web, code and file tools turn on by themselves when the prompt asks for them. Connected apps never do. Set a field to `false` to keep a tool off. The OpenAI libraries do not know these fields, so pass them through `extra_body` in Python or as extra keys in the TypeScript request.

```python
stream = client.chat.completions.create(
    model="auto",
    messages=[{"role": "user", "content": "Find this week's release notes for our CI provider and summarise the breaking changes."}],
    stream=True,
    extra_body={"web_search": True, "web_fetch": True},
)
```

You can mix both patterns: your own functions come back to you as `tool_calls`, while hosted tools run on the server.

### Connected apps

`connector_tools_enabled: true` lets a streamed request read the apps you connected to your own account, such as mail, files and calendars, and what it reads can appear in the answer. Unless your account asks before every action, reading does not stop for approval. Do not set it in an app other people write to: anyone who can type a prompt could ask for your mail. Without it, the model gets no tools for them. To leave one app out, add its id to `disabled_connector_ids`.

## Approvals

Some hosted actions need a person to agree before they run. On a streamed request, the turn then sends a chunk whose `choices[0].delta.x_agent_event.event` has `type: "approval-requested"`, with the `toolCallId`, the tool's name, a summary and its input, and then ends. The `X-AGI-Agent-Run-Id` response header names the paused run.

Show the request to your user, then answer every paused call within 24 hours:

```bash
curl {{URL.gateway}}/chat/completions/approve \
  -H "Authorization: Bearer $AGI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "run_id": "<X-AGI-Agent-Run-Id>",
    "tool_approvals": [{ "tool_call_id": "<toolCallId>", "decision": "approved" }],
    "guidance": "Only read, do not change anything."
  }'
```

The response streams the rest of the turn and can pause again. A rejected call is not run, and the agent is told it was refused. `guidance` is optional text the agent reads before it continues. [Approvals](/docs/code/approvals) explains which actions ask.

## Structured output

When your program needs data rather than prose, set `response_format` to `json_schema` with `stream: false`. The reply is checked against your schema before it is returned, and a reply that does not fit answers 502 `json_schema_not_satisfied` instead of passing bad data to your code.

## Memory and personalisation

A request made with an API key reads none of your account's memories unless it sets `memory_enabled: true`, and it never saves new ones. `personalization: false` answers without your custom instructions, profile or response style. Use it for automations that must behave the same for everyone.

## Make it reliable

- **Bound every loop.** Cap the number of steps and the time it may run.
- **Send an `Idempotency-Key`** with each request, so a retry is counted once and you can look up its cost.
- **Validate tool arguments** before you act on them. The model can be wrong, and text it read on a web page can try to steer it.
- **Ask before irreversible actions.** Money, deletes and messages to other people should wait for a person.
- **Pin a model** for automations that need stable behaviour, and watch its `deprecation_date` in `GET /models`.
- **Check the cost** with `GET /usage/turns/{requestId}` while you tune the agent.

The [API reference](/docs/api/reference) lists every field used here.
