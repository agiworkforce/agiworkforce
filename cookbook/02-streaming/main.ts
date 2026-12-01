import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
const model = process.env.AGI_MODEL || 'auto';

const client = new OpenAI({ baseURL, apiKey });

const started = Date.now();
let firstTokenAt: number | null = null;
let text = '';
let finishReason: string | null | undefined;

const stream = await client.chat.completions.create({
  model,
  messages: [{ role: 'user', content: 'Write a four line poem about a lighthouse.' }],
  max_tokens: 200,
  stream: true,
});

// Each chunk is a `chat.completion.chunk`. The text is in `choices[0].delta.content`.
// Some chunks carry no choices at all, so check before you read one.
for await (const chunk of stream) {
  const choice = chunk.choices[0];
  if (!choice) continue;
  const piece = choice.delta.content ?? '';
  if (piece && firstTokenAt === null) firstTokenAt = Date.now();
  text += piece;
  process.stdout.write(piece);
  if (choice.finish_reason) finishReason = choice.finish_reason;
}

console.log('\n');
console.log('Time to first token (ms):', firstTokenAt === null ? 'none' : firstTokenAt - started);
console.log('Total time (ms):', Date.now() - started);
console.log('Finish reason:', finishReason);

if (!text.trim()) throw new Error('The stream ended with no text.');
