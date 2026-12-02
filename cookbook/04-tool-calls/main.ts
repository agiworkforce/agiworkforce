import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}
const model = process.env.AGI_MODEL || 'auto';

const client = new OpenAI({ baseURL, apiKey });

// Sample data. In your own app these functions call your database or your API.
const ORDERS: Record<string, string> = {
  'A-100': 'shipped on Monday',
  'B-200': 'waiting for payment',
};
const DELIVERY_DAYS: Record<string, number> = { Chicago: 2, Denver: 4 };

const toolImplementations: Record<string, (args: Record<string, string>) => unknown> = {
  get_order_status: ({ order_id }) => ({ order_id, status: ORDERS[order_id ?? ''] ?? 'not found' }),
  get_delivery_days: ({ city }) => ({ city, days: DELIVERY_DAYS[city ?? ''] ?? null }),
};

// Name your tools so they do not collide with the gateway's own hosted tools
// (for example read_file). A function you declare always belongs to your app.
const tools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'get_order_status',
      description: 'Look up the status of an order by its id.',
      parameters: {
        type: 'object',
        properties: { order_id: { type: 'string', description: 'For example A-100' } },
        required: ['order_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_delivery_days',
      description: 'How many days delivery takes to a city.',
      parameters: {
        type: 'object',
        properties: { city: { type: 'string' } },
        required: ['city'],
      },
    },
  },
];

type ToolCall = { id: string; name: string; arguments: string };

// Buffered: the whole reply comes back at once.
async function readBuffered(messages: OpenAI.Chat.ChatCompletionMessageParam[]) {
  const response = await client.chat.completions.create({
    model,
    messages,
    tools,
    tool_choice: 'auto',
    max_tokens: 400,
  });
  const message = response.choices[0]!.message;
  const calls: ToolCall[] = (message.tool_calls ?? []).flatMap((call) =>
    call.type === 'function'
      ? [{ id: call.id, name: call.function.name, arguments: call.function.arguments }]
      : [],
  );
  return { text: message.content ?? '', calls };
}

// Streamed: a tool call arrives in pieces. Join the pieces that share an `index`.
async function readStreamed(messages: OpenAI.Chat.ChatCompletionMessageParam[]) {
  const stream = await client.chat.completions.create({
    model,
    messages,
    tools,
    tool_choice: 'auto',
    max_tokens: 400,
    stream: true,
  });
  let text = '';
  const byIndex = new Map<number, ToolCall>();
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (!delta) continue;
    text += delta.content ?? '';
    for (const piece of delta.tool_calls ?? []) {
      const call = byIndex.get(piece.index) ?? { id: '', name: '', arguments: '' };
      call.id ||= piece.id ?? '';
      call.name += piece.function?.name ?? '';
      call.arguments += piece.function?.arguments ?? '';
      byIndex.set(piece.index, call);
    }
  }
  return { text, calls: [...byIndex.values()] };
}

async function converse(label: string, read: typeof readBuffered) {
  console.log(`--- ${label} ---`);
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    {
      role: 'user',
      content:
        'Where is order A-100, and how many days does delivery to Chicago take? Use the tools.',
    },
  ];
  for (let round = 1; round <= 5; round += 1) {
    const { text, calls } = await read(messages);
    if (calls.length === 0) {
      console.log('Final answer:', text);
      if (!text.trim()) throw new Error('No final answer.');
      return;
    }
    // Put the assistant's tool calls into the history, then one result per call.
    messages.push({
      role: 'assistant',
      content: text || null,
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: 'function' as const,
        function: { name: call.name, arguments: call.arguments },
      })),
    });
    for (const call of calls) {
      const args = JSON.parse(call.arguments || '{}') as Record<string, string>;
      const implementation = toolImplementations[call.name];
      const result = implementation ? implementation(args) : { error: 'unknown tool' };
      console.log(`Round ${round}: ${call.name}(${call.arguments}) ->`, JSON.stringify(result));
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  throw new Error('The model kept calling tools. Stop after a fixed number of rounds.');
}

await converse('buffered', readBuffered);
await converse('streamed', readStreamed);
