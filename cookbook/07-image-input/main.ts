import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
const model = process.env.AGI_MODEL || 'auto';

const client = new OpenAI({ baseURL, apiKey });

// A 48 by 48 PNG: the left half is red and the right half is blue.
const pngBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAPklEQVR42u3OQQ0AAAgEIKNcFPunMIolnC82AlCTnEjPiRISEhISEhISEhISEhISEhISEhISEhISEhIS+gst3bSwl+or9yoAAAAASUVORK5CYII=';

// An image goes in as a content part. A data URL works, and so does a public https URL.
const response = await client.chat.completions.create({
  model,
  messages: [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'Which two colours are in this image? Answer with just the two colour names.',
        },
        {
          type: 'image_url',
          image_url: { url: `data:image/png;base64,${pngBase64}`, detail: 'low' },
        },
      ],
    },
  ],
  max_tokens: 60,
});

const answer = response.choices[0]?.message.content ?? '';
console.log('Assistant:', answer);

if (!/red/i.test(answer) || !/blue/i.test(answer)) {
  throw new Error('Expected the answer to name red and blue.');
}
