# AGI Workforce cookbook

Runnable examples for the AGI Workforce gateway. The gateway speaks the OpenAI chat format, so you use OpenAI's own libraries (`openai` on npm and pip) and point them at the gateway. There is no AGI SDK to learn.

Every recipe has the same parts: a short README, a TypeScript version (`main.ts`), a Python version (`main.py`) and an `.env.example` that lists the variables it reads.

## Before you start

1. Get an AGI API key. Create one in the [developer console](https://agiworkforce.com/developers). Keys need a plan that includes Cloud API access.
2. Know your base URL. It is `https://agiworkforce.com/api/llm/v1`.
3. Install what you need:

   ```bash
   npm install            # TypeScript recipes
   python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # Python recipes
   ```

4. Put your settings in `.env` and load them:

   ```bash
   cp .env.example .env   # then fill in AGI_API_KEY and AGI_BASE_URL
   set -a; source .env; set +a
   ```

## The recipes

| Recipe                                                 | What it shows                                                        |
| ------------------------------------------------------ | -------------------------------------------------------------------- |
| [01-chat](01-chat)                                     | A chat completion, a system prompt, a second turn, token counts      |
| [02-streaming](02-streaming)                           | Tokens as they arrive, time to first token                           |
| [03-models](03-models)                                 | List models, filter by capability, read the Auto modes               |
| [04-tool-calls](04-tool-calls)                         | Your own functions as tools, buffered and streamed                   |
| [05-json-output](05-json-output)                       | `json_object`, `json_schema` and what is refused                     |
| [06-auto-routing](06-auto-routing)                     | `auto` against a named model, routing profiles, route preview        |
| [07-image-input](07-image-input)                       | Send an image and ask about it                                       |
| [08-usage-and-cost](08-usage-and-cost)                 | Plan usage, a cost estimate, the settled cost of one request         |
| [09-errors-and-rate-limits](09-errors-and-rate-limits) | Every error class, a real 429, and a retry that honors `Retry-After` |

## Run one recipe

```bash
npx tsx 01-chat/main.ts
.venv/bin/python 01-chat/main.py
```

## Run them all

```bash
./run-all.sh --base-url "$AGI_BASE_URL" --api-key "$AGI_API_KEY"
```

It runs each recipe in both languages, prints pass or fail, and saves each run's output under `runs/`. Useful flags:

- `--model <id>` pins one model for every recipe that takes `AGI_MODEL`. Take an id from recipe 03.
- `--only 01,02` runs only those recipes. `--skip 06` leaves some out.
- `--lang ts` or `--lang py` runs one language.

Recipe 06 always sends `auto` requests, because that is what it shows. Auto can choose any model your account may use. Skip it with `--skip 06` if you want to control which model runs.

Recipe 09 sends a burst of requests on purpose, to reach the rate limit. Run it last, and give the limit a minute to clear before you run it again.

## Models

No recipe hardcodes a model id. They send `auto`, which lets the gateway choose, or read the id from `AGI_MODEL`. Model ids change as models come and go, so list the current ones with recipe 03.

## What is not here

- Embeddings. The embeddings endpoint accepts a session token and refuses API keys.
- Audio transcription. It is in the [API reference](https://agiworkforce.com/api-docs), but no recipe covers it yet.
- The Responses, Assistants, Batch, Files and Images APIs. The gateway does not offer them.

## Learn more

- [API docs](https://agiworkforce.com/api-docs) and the [OpenAPI file](https://agiworkforce.com/openapi.json)

## Licence

MIT. See [LICENSE](LICENSE).
