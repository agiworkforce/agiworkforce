import os
import sys

from openai import OpenAI

base_url = os.environ.get("AGI_BASE_URL")
api_key = os.environ.get("AGI_API_KEY")
if not base_url or not api_key:
    sys.exit("Set AGI_BASE_URL and AGI_API_KEY. See .env.example.")
model = os.environ.get("AGI_MODEL") or "auto"

client = OpenAI(base_url=base_url, api_key=api_key)

# A 48 by 48 PNG: the left half is red and the right half is blue.
png_base64 = (
    "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAPklEQVR42u3OQQ0AAAgEIKNcFPunMIolnC82AlCTnEjPiRISEhISEhISEhISEhISEhISEhISEhISEhIS+gst3bSwl+or9yoAAAAASUVORK5CYII="
)

# An image goes in as a content part. A data URL works, and so does a public https URL.
response = client.chat.completions.create(
    model=model,
    messages=[
        {
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": "Which two colours are in this image? Answer with just the two colour names.",
                },
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/png;base64,{png_base64}", "detail": "low"},
                },
            ],
        }
    ],
    max_tokens=60,
)

answer = response.choices[0].message.content or ""
print("Assistant:", answer)

lowered = answer.lower()
if "red" not in lowered or "blue" not in lowered:
    sys.exit("Expected the answer to name red and blue.")
