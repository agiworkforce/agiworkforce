# Models

Lists the models your key may use, counts how many accept tools, structured output and images, and prints the Auto modes and routing profiles.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 03-models/main.ts
.venv/bin/python 03-models/main.py
```

Run both from the cookbook folder.

## What to know

- The key needs the `models:read` scope.
- The OpenAI library's `models.list()` drops the gateway's extra fields, so this recipe reads the raw response to get capabilities, plan tier and the Auto modes.
- Each model lists the optional parameters it accepts. A parameter that is not on the list, such as `top_p` or `seed` on some models, answers `400 unsupported_parameter`.
- Use an id from this list as `AGI_MODEL` in the other recipes.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
9 models are available to this key.

Accept tool calls: 9
Support structured output: 9
Accept image input: 7

First five models:
- <model-id> | provider anthropic | plan pro | context 1000000 | max output 8192
- <model-id> | provider anthropic | plan free | context 1000000 | max output 8192
- <model-id> | provider google | plan basic | context 1048576 | max output 8192
- <model-id> | provider deepseek | plan pro | context 1000000 | max output 8192
- <model-id> | provider google | plan basic | context 1048576 | max output 8192

Optional parameters <model-id> accepts: ['stop', 'user']

Auto modes you can send as the model: ['auto']
Routing profiles for Auto: ['auto', 'speed', 'quality', 'cost']
```
