# Auto routing

Sends the same question as `auto`, as `auto` with each routing profile, and as a named model, and prints which model served each. It ends with a route preview, which shows the choice Auto would make without running anything.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 06-auto-routing/main.ts
.venv/bin/python 06-auto-routing/main.py
```

Run both from the cookbook folder.

## What to know

- `auto` lets the gateway pick a model for every request. `routing_profile` (`speed`, `quality` or `cost`) steers that choice. A named model is served as asked and the profile is ignored.
- The named step needs `AGI_MODEL`. Without it the step is skipped.
- `routing_profile` is not an OpenAI field, so the Python version sends it in `extra_body`.
- Auto can pick any model your account may use. If you must control the model, pin one with `AGI_MODEL` in the other recipes and skip this one.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
auto: asked for "auto", served by anthropic as <model-id>
auto + speed: asked for "auto", served by anthropic as <model-id>
auto + quality: asked for "auto", served by anthropic as <model-id>
auto + cost: asked for "auto", served by anthropic as <model-id>
named: asked for "<model-id>", served by anthropic as <model-id>

route preview: candidates 10
route preview: Auto would choose <model-id> from <provider>
route preview: live request executed? False
```
