import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
const model = process.env.AGI_MODEL || 'auto';

const client = new OpenAI({ baseURL, apiKey });

const note = 'Maria Lopez, 34, is a nurse in Austin and speaks Spanish and English.';

// 1. json_object: the reply is a single valid JSON object. You choose the keys in the prompt.
const loose = await client.chat.completions.create({
  model,
  messages: [
    {
      role: 'user',
      content: `Extract name, age, job, city and languages from this note as JSON.\n\n${note}`,
    },
  ],
  response_format: { type: 'json_object' },
  max_tokens: 300,
});
const looseObject = JSON.parse(loose.choices[0]!.message.content ?? '');
console.log('json_object:', looseObject);

// 2. json_schema: the gateway checks the reply against your schema before it returns it.
const schema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    age: { type: 'integer', minimum: 0 },
    job: { type: 'string' },
    city: { type: 'string' },
    languages: { type: 'array', items: { type: 'string' }, minItems: 1 },
  },
  required: ['name', 'age', 'job', 'city', 'languages'],
  additionalProperties: false,
};

try {
  const strict = await client.chat.completions.create({
    model,
    messages: [{ role: 'user', content: `Extract the person from this note.\n\n${note}` }],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'person', schema, strict: true },
    },
    max_tokens: 300,
  });
  const person = JSON.parse(strict.choices[0]!.message.content ?? '') as {
    name: string;
    age: number;
    languages: string[];
  };
  console.log('json_schema:', person);
  if (typeof person.age !== 'number' || person.languages.length === 0) {
    throw new Error('The reply broke the schema.');
  }
} catch (error) {
  // A reply that cannot satisfy the schema answers 502 json_schema_not_satisfied.
  // A model without structured output answers 400 model_no_structured_output.
  if (error instanceof OpenAI.APIError) {
    console.error(`The gateway refused: ${error.status} ${error.code ?? ''} ${error.message}`);
  }
  throw error;
}

// 3. Both modes need a buffered reply. Asking for a stream is refused.
try {
  await client.chat.completions.create({
    model,
    messages: [{ role: 'user', content: 'Reply with {"ok": true}' }],
    response_format: { type: 'json_object' },
    stream: true,
  });
  throw new Error('Expected the gateway to refuse a streamed JSON request.');
} catch (error) {
  if (!(error instanceof OpenAI.APIError)) throw error;
  console.log(`stream with json_object: ${error.status} ${error.message}`);
}
