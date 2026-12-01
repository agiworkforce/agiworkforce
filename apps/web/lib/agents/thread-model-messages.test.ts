// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  openAIWireRequestToChatRequest,
  type OpenAIWireMessage,
} from '@agiworkforce/provider-protocol';
import { createProviderAdapter } from '@agiworkforce/providers-factory';
import type { ChatRequest } from '@agiworkforce/types';

import { parseChatCompletionRequestBody } from '@/app/api/llm/v1/chat/completions/lib/request-processor';

import { loadThreadModelMessages } from './thread-model-messages';

const CONVERSATION_ID = 'd219e54f-e9b1-4fa6-909b-3712143ed674';
const TEXT_BEFORE_CALL = 'I’ll set up a recurring task.';
const TEXT_AFTER_CALL = '\n\nScheduled: the current UTC time will be posted here every 15 minutes.';
const SCHEDULE_RESULT =
  '{"created":true,"id":"c083658c-4598-4ff8-8b47-330f17310775","name":"Post current UTC time"}';

interface StoredRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  metadata: Record<string, unknown>;
}

/** The earlier turn as web_messages stores it, with the call id the serving provider issued. */
function scheduledThread(toolCallId: string | undefined): StoredRow[] {
  return [
    {
      id: '84f79493-3003-419a-9023-c5ff14830436',
      role: 'user',
      content: 'Every 15 minutes, post the current UTC time here.',
      metadata: {},
    },
    {
      id: '97ee9c91-86f8-4de7-9cd6-de2e4e39ec04',
      role: 'assistant',
      content: `${TEXT_BEFORE_CALL}${TEXT_AFTER_CALL}`,
      metadata: {
        toolTextOffsets: [TEXT_BEFORE_CALL.length],
        tools: [
          {
            id: '97ee9c91-86f8-4de7-9cd6-de2e4e39ec04-create_schedule-1',
            name: 'create_schedule',
            status: 'completed',
            result: SCHEDULE_RESULT,
            parameters: { name: 'Post current UTC time', recurrence: 'interval', everyMinutes: 15 },
            ...(toolCallId ? { toolCallId } : {}),
          },
        ],
      },
    },
  ];
}

function dbReturning(rows: StoredRow[]): DatabaseAdapter {
  return {
    // The loader asks for the newest rows first and reverses them.
    query: async () => [...rows].reverse(),
  } as unknown as DatabaseAdapter;
}

/** The schedule tool as a later turn of the same agent thread offers it. */
const SCHEDULE_TOOL = {
  type: 'function' as const,
  function: {
    name: 'create_schedule',
    description: 'Schedule a recurring task in this chat.',
    parameters: { type: 'object' },
  },
};

async function nextTurnRequest(rows: StoredRow[], offersTools = true): Promise<ChatRequest> {
  const { messages } = await loadThreadModelMessages(dbReturning(rows), CONVERSATION_ID);
  return openAIWireRequestToChatRequest({
    model: 'model-under-test',
    messages: [
      ...(messages as OpenAIWireMessage[]),
      { role: 'user', content: 'What did you just schedule for me?' },
    ],
    ...(offersTools ? { tools: [SCHEDULE_TOOL] } : {}),
  });
}

/** The body a provider family is sent; the request is refused so no stream is needed. */
async function sentBody(
  providerId: 'anthropic' | 'openai',
  request: ChatRequest,
): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  const fetchMock = (async (_url: unknown, init?: RequestInit) => {
    body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response('{"error":{"message":"stop"}}', { status: 400 });
  }) as typeof fetch;
  const adapter = createProviderAdapter(providerId, {
    apiKey: 'test-key',
    fetch: fetchMock,
  } as never);
  try {
    for await (const chunk of adapter.stream(
      { ...request, maxOutputTokens: 16 },
      new AbortController().signal,
    )) {
      void chunk;
    }
  } catch {
    // The refusal is the point: only the body matters.
  }
  return body;
}

function anthropicToolHistory(body: Record<string, unknown>) {
  const blocks = (body['messages'] as Array<{ role: string; content: unknown }>).flatMap(
    (message): Array<Record<string, unknown>> =>
      Array.isArray(message.content)
        ? (message.content as Array<Record<string, unknown>>).map((block) => ({
            role: message.role,
            ...block,
          }))
        : [],
  );
  return {
    uses: blocks.filter((block) => block['type'] === 'tool_use'),
    results: blocks.filter((block) => block['type'] === 'tool_result'),
  };
}

function openAIToolHistory(body: Record<string, unknown>) {
  const items = (body['input'] ?? body['messages']) as Array<Record<string, unknown>>;
  const chatCalls = items.flatMap(
    (item) => (item['tool_calls'] as Array<Record<string, unknown>> | undefined) ?? [],
  );
  const calls = [
    ...chatCalls.map((call) => ({
      id: call['id'],
      name: (call['function'] as { name: string }).name,
      arguments: (call['function'] as { arguments: string }).arguments,
    })),
    ...items
      .filter((item) => item['type'] === 'function_call')
      .map((item) => ({ id: item['call_id'], name: item['name'], arguments: item['arguments'] })),
  ];
  const results = [
    ...items
      .filter((item) => item['role'] === 'tool')
      .map((item) => ({ id: item['tool_call_id'], output: item['content'] })),
    ...items
      .filter((item) => item['type'] === 'function_call_output')
      .map((item) => ({ id: item['call_id'], output: item['output'] })),
  ];
  return { calls, results };
}

describe('a later turn sees the tool calls an earlier turn made', () => {
  // The earlier turn's call id comes from whichever provider served it; a row
  // written before ids were kept has none.
  it.each([
    ['an OpenAI call id', 'call_85d3c08557394d6493584fa17d83cf6c'],
    ['an Anthropic call id', 'toolu_01A09q90qw90lq917835lq9'],
    ['no stored call id', undefined],
  ])('sends an Anthropic model the earlier call and its result (%s)', async (_label, callId) => {
    const body = await sentBody('anthropic', await nextTurnRequest(scheduledThread(callId)));
    const { uses, results } = anthropicToolHistory(body);

    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatchObject({
      role: 'assistant',
      name: 'create_schedule',
      input: { everyMinutes: 15, name: 'Post current UTC time', recurrence: 'interval' },
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ role: 'user', tool_use_id: uses[0]!['id'] });
    expect(JSON.stringify(results[0]!['content'])).toContain('\\"created\\":true');
  });

  it.each([
    ['an OpenAI call id', 'call_85d3c08557394d6493584fa17d83cf6c'],
    ['an Anthropic call id', 'toolu_01A09q90qw90lq917835lq9'],
    ['no stored call id', undefined],
  ])('sends an OpenAI model the earlier call and its result (%s)', async (_label, callId) => {
    const body = await sentBody('openai', await nextTurnRequest(scheduledThread(callId)));
    const { calls, results } = openAIToolHistory(body);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.name).toBe('create_schedule');
    expect(JSON.parse(String(calls[0]?.arguments))).toEqual({
      everyMinutes: 15,
      name: 'Post current UTC time',
      recurrence: 'interval',
    });
    expect(results).toEqual([{ id: calls[0]?.id, output: SCHEDULE_RESULT }]);
  });

  it('keeps the reply text around the call in order', async () => {
    const { messages } = await loadThreadModelMessages(
      dbReturning(scheduledThread('call_1')),
      CONVERSATION_ID,
    );

    expect(messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
    ]);
    expect(messages[1]?.content).toBe(TEXT_BEFORE_CALL);
    expect(messages[3]?.content).toBe(TEXT_AFTER_CALL);
  });
  it('builds a history the completions route accepts', async () => {
    const { messages } = await loadThreadModelMessages(
      dbReturning(scheduledThread(undefined)),
      CONVERSATION_ID,
    );
    const parsed = parseChatCompletionRequestBody({
      model: 'model-under-test',
      stream: true,
      messages: [...messages, { role: 'user', content: 'What did you just schedule for me?' }],
    });

    expect(parsed.success).toBe(true);
  });
  it.each(['anthropic', 'openai'] as const)(
    'tells %s the earlier call and its result as text on a turn that offers no tools',
    async (providerId) => {
      const body = JSON.stringify(
        await sentBody(providerId, await nextTurnRequest(scheduledThread('call_1'), false)),
      );

      expect(body).not.toContain('tool_use');
      expect(body).not.toContain('tool_calls');
      expect(body).not.toContain('function_call');
      expect(body).toContain('[Called create_schedule with');
      expect(body).toContain('created');
    },
  );
});
