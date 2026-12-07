import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
// The estimate needs a real model id, not "auto". Pick one from recipe 03.
const namedModel = process.env.AGI_MODEL;
const model = namedModel || 'auto';

const client = new OpenAI({ baseURL, apiKey });
// The usage endpoints live one level up from /llm/v1, on the same host. The same key works there.
const usage = client.withOptions({ baseURL: baseURL.replace(/\/llm\/v1\/?$/, '') });

const body = {
  model,
  messages: [{ role: 'user' as const, content: 'Name three rivers in Europe.' }],
  max_tokens: 100,
};

// 1. How much of the plan is used. Needs the usage:read scope.
const balance = (await client.get('/credits/balance')) as {
  credits: { usage_percentage: number; has_usage_remaining: boolean };
};
console.log('Used so far (%):', balance.credits.usage_percentage);
console.log('Usage remaining:', balance.credits.has_usage_remaining);

// 2. What this request would cost, before you send it. No model call, no charge.
if (namedModel) {
  const estimate = (await usage.post('/usage/estimate', { body })) as {
    input_tokens: number;
    credits: { min: number; max: number };
  };
  console.log('Estimate: input tokens', estimate.input_tokens, '| credits', estimate.credits);
} else {
  console.log('Estimate: skipped, set AGI_MODEL to a model id. It does not accept "auto".');
}

// 3. Send it with your own Idempotency-Key. The key is the request's name for the rest of this recipe.
const idempotencyKey = crypto.randomUUID();
const { data: completion, response } = await client.chat.completions
  .create(body, { headers: { 'Idempotency-Key': idempotencyKey } })
  .withResponse();
console.log('Assistant:', completion.choices[0]?.message.content);
// Present only when this request took the account to 80% of a usage window or more.
console.log('X-Quota-Warning:', response.headers.get('x-quota-warning') ?? 'none');

// 4. Look up what it settled at. It reads "pending" for a moment, so poll.
// `funding` says who paid: `plan` (then credits is 0, and planSharePercent, when present, is the
// share of the plan's week) or `credits` (then credits is the cost).
type Settled = {
  status: string;
  credits: number | null;
  funding?: 'plan' | 'credits';
  planSharePercent?: number;
};
let settled = null as Settled | null;
for (let attempt = 0; attempt < 10; attempt += 1) {
  settled = (await usage.get(`/usage/turns/${idempotencyKey}`)) as Settled;
  if (settled?.status === 'settled') break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
console.log('Settled:', settled);
if (settled?.status !== 'settled') throw new Error('The request never settled.');
