# JSON output

Asks for JSON two ways: `json_object` (any valid object) and `json_schema` (an object that must match your schema). It then shows that a streamed JSON request is refused.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 05-json-output/main.ts
.venv/bin/python 05-json-output/main.py
```

Run both from the cookbook folder.

## What to know

- With `json_schema` the gateway checks the reply before it returns it. A reply that cannot match answers `502 json_schema_not_satisfied`. A model without structured output answers `400 model_no_structured_output`. Retry the first, pick another model for the second.
- Both modes need `stream: false`.
- Only the schema keywords listed in the [API reference](https://agiworkforce.com/api-docs) are accepted. Any other keyword is refused with 400.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
json_object: {'name': 'Maria Lopez', 'age': 34, 'job': 'nurse', 'city': 'Austin', 'languages': ['Spanish', 'English']}
json_schema: {'name': 'Maria Lopez', 'age': 34, 'job': 'nurse', 'city': 'Austin', 'languages': ['Spanish', 'English']}
stream with json_object: 400 Error code: 400 - response_format.type: response_format type 'json_object' requires stream: false. A streamed response is delivered before it can be validated as JSON, so the guarantee could not be kept.
```
