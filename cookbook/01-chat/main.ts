import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
// "auto" lets the gateway pick a model for each request. Set AGI_MODEL to pin one.
const model = process.env.AGI_MODEL || 'auto';

const client = new OpenAI({ baseURL, apiKey });

const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
  { role: 'system', content: 'You are a concise assistant. Answer in one or two sentences.' },
  { role: 'user', content: 'Why is the sky blue?' },
];

const first = await client.chat.completions.create({ model, messages, max_tokens: 200 });
const firstReply = first.choices[0]?.message.content ?? '';
console.log('Assistant:', firstReply);
console.log('Finish reason:', first.choices[0]?.finish_reason);
const usage = first.usage;
console.log(
  `Tokens: ${usage?.prompt_tokens} in, ${usage?.completion_tokens} out, ${usage?.total_tokens} total`,
);

// The API keeps no conversation. To continue, send the whole history back.
messages.push({ role: 'assistant', content: firstReply });
messages.push({ role: 'user', content: 'Now say it for a five year old.' });

const second = await client.chat.completions.create({ model, messages, max_tokens: 200 });
console.log('\nAssistant:', second.choices[0]?.message.content);

// The gateway adds an `x_agi_workforce` object that says who served the turn.
const meta = (second as unknown as { x_agi_workforce?: { provider?: string } }).x_agi_workforce;
console.log('\nServed by provider:', meta?.provider);

if (!firstReply || !second.choices[0]?.message.content) {
  throw new Error('The gateway returned an empty reply.');
}
