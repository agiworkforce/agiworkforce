import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
const model = process.env.AGI_MODEL || 'auto';
// Optional: a key created with only the models:read scope, to see a 403.
const narrowKey = process.env.AGI_API_KEY_MODELS_ONLY;

// maxRetries 0 shows you every error. The library retries 429 and 5xx twice by default,
// which is right for production and hides the error while you learn.
const client = new OpenAI({ baseURL, apiKey, maxRetries: 0 });

const hello = [{ role: 'user' as const, content: 'Say hi in three words.' }];

// One place to turn any failure into a line you can log.
function describe(error: unknown): string {
  if (error instanceof OpenAI.APIError) {
    const parts = [`status ${error.status}`, `code ${error.code ?? 'none'}`];
    return `${parts.join(', ')}: ${error.message}`;
  }
  return String(error);
}

async function expectError(label: string, status: number, run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    if (error instanceof OpenAI.APIError && error.status === status) {
      console.log(`${label}: ${describe(error)}`);
      return;
    }
    throw error;
  }
  throw new Error(`${label}: expected status ${status}, but the call worked.`);
}

// 400: the request is wrong. Fix it, do not retry. Here n=2 is refused because each request returns one answer.
await expectError('bad parameter', 400, () =>
  client.chat.completions.create({ model, messages: hello, n: 2 }),
);

// 422: a model id the gateway cannot serve. Check the id against recipe 03.
await expectError('unknown model', 422, () =>
  client.chat.completions.create({ model: 'no-such-model', messages: hello }),
);

// 401: the key is missing, wrong or revoked.
const wrongKey = new OpenAI({
  baseURL,
  apiKey: 'sk_live_not_a_real_key_0123456789',
  maxRetries: 0,
});
await expectError('wrong key', 401, () =>
  wrongKey.chat.completions.create({ model, messages: hello }),
);

// 403: the key is real but lacks the scope this call needs (inference:write).
if (narrowKey) {
  const narrow = new OpenAI({ baseURL, apiKey: narrowKey, maxRetries: 0 });
  await expectError('missing scope', 403, () =>
    narrow.chat.completions.create({ model, messages: hello }),
  );
} else {
  console.log('missing scope: skipped, set AGI_API_KEY_MODELS_ONLY to see a 403.');
}

// 402 means managed usage is used up, and the error carries `resets_at`. 5xx means the gateway or the
// model provider failed. The library throws OpenAI.APIError for 402, InternalServerError for 5xx.

// 429: too many requests. The route preview shares the chat limit and calls no model, so it is a
// free way to reach the limit. Send batches of 20 until one is refused. The limit depends on your plan.
const limited: InstanceType<typeof OpenAI.RateLimitError>[] = [];
let sent = 0;
while (limited.length === 0 && sent < 400) {
  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      client
        .post('/route/preview', { body: { selection: 'auto', taskType: 'general' } })
        .then(() => 'ok' as const)
        .catch((error: unknown) => error),
    ),
  );
  sent += results.length;
  for (const result of results) {
    if (result instanceof OpenAI.RateLimitError) limited.push(result);
    else if (result !== 'ok') throw result;
  }
}
console.log(`sent ${sent} requests: ${sent - limited.length} ok, ${limited.length} rate limited`);
if (!limited[0]) throw new Error('No 429 after 400 requests. Is the limit switched off?');
const headers = limited[0].headers as unknown as Headers;
console.log('429 Retry-After (seconds):', headers.get('retry-after'));
console.log('429 X-RateLimit-Remaining:', headers.get('x-ratelimit-remaining'));
console.log('429 body code:', limited[0].code);

// The right reaction to a 429 or a 5xx: wait for Retry-After, then try again with the same Idempotency-Key.
async function withRetry<T>(run: () => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const retryable =
        error instanceof OpenAI.RateLimitError || error instanceof OpenAI.InternalServerError;
      if (!retryable || attempt >= attempts) throw error;
      const header = Number((error.headers as unknown as Headers)?.get('retry-after'));
      const seconds = Number.isFinite(header) && header > 0 ? header : 2 ** attempt;
      console.log(`attempt ${attempt} failed (${describe(error)}). Waiting ${seconds}s.`);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }
  }
}

const key = crypto.randomUUID();
const reply = await withRetry(() =>
  client.chat.completions.create(
    { model, messages: hello, max_tokens: 30 },
    { headers: { 'Idempotency-Key': key } },
  ),
);
console.log('after the limit cleared:', reply.choices[0]?.message.content);
