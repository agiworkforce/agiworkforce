# Tool calls

Gives the model two functions of your own, runs the calls it asks for, sends the results back, and repeats until the model answers. It does this twice, once buffered and once streamed.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 04-tool-calls/main.ts
.venv/bin/python 04-tool-calls/main.py
```

Run both from the cookbook folder.

## What to know

- A function you declare belongs to your app. The gateway returns the call to you, you run it, and you answer with a `tool` message that carries the same `tool_call_id`.
- When you stream, a call arrives in pieces. Join the pieces that share an `index`.
- Stop after a fixed number of rounds so a confused model cannot loop forever.
- The tool data in the recipe is sample data. Replace it with your own code.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
--- buffered ---
Round 1: get_order_status({"order_id": "A-100"}) -> {"order_id": "A-100", "status": "shipped on Monday"}
Round 1: get_delivery_days({"city": "Chicago"}) -> {"city": "Chicago", "days": 2}
Final answer: Order A-100 shipped on Monday. Delivery to Chicago takes 2 days.
--- streamed ---
Round 1: get_order_status({"order_id": "A-100"}) -> {"order_id": "A-100", "status": "shipped on Monday"}
Round 1: get_delivery_days({"city": "Chicago"}) -> {"city": "Chicago", "days": 2}
Final answer: Order A-100 shipped on Monday. Delivery to Chicago takes 2 days.
```
