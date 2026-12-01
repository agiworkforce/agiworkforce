# Chat

Sends a chat completion, then a second turn that carries the first answer, and prints the token counts and which provider served it.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 01-chat/main.ts
.venv/bin/python 01-chat/main.py
```

Run both from the cookbook folder.

## What to know

- The API holds no conversation. You send the whole history each time.
- `x_agi_workforce` is a field the gateway adds to every buffered reply. It names the provider that served the turn.
- `AGI_MODEL` is optional. Without it the recipe sends `auto`.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
Assistant: The sky looks blue because molecules in the atmosphere scatter short-wavelength light (blue) much more strongly than longer wavelengths (red), a process called Rayleigh scattering. This scattered blue light reaches your eyes from every direction in the sky, so it appears blue.
Finish reason: stop
Tokens: 38 in, 93 out, 131 total

Assistant: Sunlight has all the colors in it, and the air bounces the blue light around the sky more than the other colors. So when you look up, blue light is coming at you from everywhere!

Served by provider: anthropic
```
