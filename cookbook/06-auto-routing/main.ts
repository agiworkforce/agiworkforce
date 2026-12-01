import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
// Needed only for the "named model" step. Pick an id from GET /models (recipe 03).
const namedModel = process.env.AGI_MODEL;

const client = new OpenAI({ baseURL, apiKey });

interface Served {
  x_agi_workforce?: {
    provider?: string;
    routing?: { resolved_model?: string; task_type?: string };
  };
}

async function ask(label: string, body: Record<string, unknown>) {
  // The OpenAI types do not know the gateway's extra fields, so build the body loosely.
  const response = await client.chat.completions.create({
    messages: [{ role: 'user', content: 'In one sentence, what is a hash map?' }],
    max_tokens: 120,
    ...body,
  } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);
  const served = (response as unknown as Served).x_agi_workforce;
  console.log(
    `${label}: asked for "${String(body.model)}", served by ${served?.provider} as ${served?.routing?.resolved_model}`,
  );
  return response;
}

// 1. Auto. The gateway picks a model for each request.
await ask('auto', { model: 'auto' });

// 2. Auto with a routing profile: speed, quality or cost. "auto" leaves it to the gateway.
for (const routing_profile of ['speed', 'quality', 'cost']) {
  await ask(`auto + ${routing_profile}`, { model: 'auto', routing_profile });
}

// 3. A named model. The profile is ignored, and the gateway serves the model you asked for.
if (namedModel) {
  const response = await ask('named', { model: namedModel });
  if (!response.choices[0]?.message.content) throw new Error('Empty reply.');
} else {
  console.log('named: skipped, set AGI_MODEL to try a named model.');
}

// 4. Preview the route Auto would take, without running anything.
const preview = (await client.post('/route/preview', {
  body: { selection: 'auto', taskType: 'general' },
})) as {
  selected: { modelKey: string; provider: string };
  candidates: { modelKey: string; admitted: boolean }[];
  liveRequestExecuted: boolean;
};
console.log('\nroute preview: candidates', preview.candidates.length);
console.log(
  'route preview: Auto would choose',
  preview.selected.modelKey,
  'from',
  preview.selected.provider,
);
console.log('route preview: live request executed?', preview.liveRequestExecuted);
if (preview.liveRequestExecuted !== false) throw new Error('A preview must not run a request.');
