# Image input

Sends a small generated image as a data URL and asks which colours it contains.

## Run it

Set the variables in `.env.example` (see the [top README](../README.md)), then:

```bash
npx tsx 07-image-input/main.ts
.venv/bin/python 07-image-input/main.py
```

Run both from the cookbook folder.

## What to know

- An image goes in as an `image_url` content part. A base64 data URL and a public https URL both work.
- `detail` can be `auto`, `low`, `high` or `original`. `GET /models` lists the values each model accepts in `image_detail`; a value the model does not accept answers `400 image_detail_unsupported`.
- Pin a model with `AGI_MODEL` if you want to control which one reads the image. Recipe 03 shows which models accept images.

## Expected output

This is a real run of the Python version against a test server. Model ids are shown as `<model-id>`. The words and numbers will differ on yours. The TypeScript version prints the same things.

```text
Assistant: Red and blue
```
