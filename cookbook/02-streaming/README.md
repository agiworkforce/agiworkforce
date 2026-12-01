# Streaming

Streams a reply with `stream: true`, prints each piece as it arrives, and measures the time to the first token.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 02-streaming/main.ts
.venv/bin/python 02-streaming/main.py
```

Run both from the cookbook folder.

## What to know

- Read `choices[0].delta.content` from every chunk. A chunk can arrive with no `choices`, so check first.
- The gateway also sends extra fields in `delta` (for example `x_tool_status`). A client that does not know them can ignore them.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
Upon the rocky cliff it stands alone,
Its steady beam a promise through the night,
A guiding star for sailors far from home,
Turning stormy darkness into light.

Time to first token (ms): 617
Total time (ms): 1169
Finish reason: stop
```
