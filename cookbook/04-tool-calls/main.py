import json
import os
import sys

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
model = os.environ.get("AGI_MODEL") or "auto"

client = OpenAI(base_url=base_url, api_key=api_key)

# Sample data. In your own app these functions call your database or your API.
ORDERS = {"A-100": "shipped on Monday", "B-200": "waiting for payment"}
DELIVERY_DAYS = {"Chicago": 2, "Denver": 4}


def get_order_status(order_id):
    return {"order_id": order_id, "status": ORDERS.get(order_id, "not found")}


def get_delivery_days(city):
    return {"city": city, "days": DELIVERY_DAYS.get(city)}


implementations = {"get_order_status": get_order_status, "get_delivery_days": get_delivery_days}

# Name your tools so they do not collide with the gateway's own hosted tools
# (for example read_file). A function you declare always belongs to your app.
tools = [
    {
        "type": "function",
        "function": {
            "name": "get_order_status",
            "description": "Look up the status of an order by its id.",
            "parameters": {
                "type": "object",
                "properties": {"order_id": {"type": "string", "description": "For example A-100"}},
                "required": ["order_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_delivery_days",
            "description": "How many days delivery takes to a city.",
            "parameters": {
                "type": "object",
                "properties": {"city": {"type": "string"}},
                "required": ["city"],
            },
        },
    },
]


def read_buffered(messages):
    """Buffered: the whole reply comes back at once."""
    response = client.chat.completions.create(
        model=model, messages=messages, tools=tools, tool_choice="auto", max_tokens=400
    )
    message = response.choices[0].message
    calls = [
        {"id": c.id, "name": c.function.name, "arguments": c.function.arguments}
        for c in (message.tool_calls or [])
        if c.type == "function"
    ]
    return message.content or "", calls


def read_streamed(messages):
    """Streamed: a tool call arrives in pieces. Join the pieces that share an `index`."""
    stream = client.chat.completions.create(
        model=model, messages=messages, tools=tools, tool_choice="auto", max_tokens=400, stream=True
    )
    text = ""
    by_index = {}
    for chunk in stream:
        if not chunk.choices:
            continue
        delta = chunk.choices[0].delta
        text += delta.content or ""
        for piece in delta.tool_calls or []:
            call = by_index.setdefault(piece.index, {"id": "", "name": "", "arguments": ""})
            call["id"] = call["id"] or (piece.id or "")
            if piece.function:
                call["name"] += piece.function.name or ""
                call["arguments"] += piece.function.arguments or ""
    return text, list(by_index.values())


def converse(label, read):
    print(f"--- {label} ---")
    messages = [
        {
            "role": "user",
            "content": "Where is order A-100, and how many days does delivery to Chicago take? Use the tools.",
        }
    ]
    for round_number in range(1, 6):
        text, calls = read(messages)
        if not calls:
            print("Final answer:", text)
            if not text.strip():
                sys.exit("No final answer.")
            return
        # Put the assistant's tool calls into the history, then one result per call.
        messages.append(
            {
                "role": "assistant",
                "content": text or None,
                "tool_calls": [
                    {
                        "id": c["id"],
                        "type": "function",
                        "function": {"name": c["name"], "arguments": c["arguments"]},
                    }
                    for c in calls
                ],
            }
        )
        for call in calls:
            args = json.loads(call["arguments"] or "{}")
            implementation = implementations.get(call["name"])
            result = implementation(**args) if implementation else {"error": "unknown tool"}
            print(f"Round {round_number}: {call['name']}({call['arguments']}) ->", json.dumps(result))
            messages.append(
                {"role": "tool", "tool_call_id": call["id"], "content": json.dumps(result)}
            )
    sys.exit("The model kept calling tools. Stop after a fixed number of rounds.")


converse("buffered", read_buffered)
converse("streamed", read_streamed)
