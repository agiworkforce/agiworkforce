import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { INTERACTIVE_CARD_SCHEMA_VERSION } from '@agiworkforce/types';

type WeatherToolServiceModule = typeof import('@/lib/services/weather-tool-service');
type CurrencyToolServiceModule = typeof import('@/lib/services/currency-tool-service');
type TimeToolServiceModule = typeof import('@/lib/services/time-tool-service');
type StockQuoteToolServiceModule =
  typeof import('@/lib/services/stock-quote/stock-quote-tool-service');

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));

const CARD_TRAILER = 'THE USER CAN ALREADY SEE THIS CARD';
const PLAIN_TRAILER = 'STATE THESE FIGURES IN TEXT WITH SOURCE AND TIME';

// The services are exercised in their own tests; here they return a fixed outcome so the
// loop's decision (card event and which result the model reads) is the only thing under test.
const outcome = vi.hoisted(() => ({
  ok: true as const,
  content: 'figures',
  plainContent: 'figures',
  card: undefined as unknown,
}));

function fixedCard(toolName: string, toolCallId: string) {
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: toolCallId,
      kind: 'answer-ui.v1',
      createdAt: '2026-11-28T00:00:00.000Z',
      fallback: { headline: 'Live data', text: 'figures' },
      producedBy: { toolCallId, toolName },
      body: { title: 'Live data', blocks: [{ type: 'text', id: 'note', markdown: 'figures' }] },
    },
  });
  if (!card?.recognized) throw new Error('fixture card did not parse');
  return card;
}

vi.mock('@/lib/services/weather-tool-service', async (importOriginal) => ({
  ...(await importOriginal<WeatherToolServiceModule>()),
  executeWeatherTool: vi.fn(async (_args: unknown, ctx: { toolCallId: string }) => ({
    ...outcome,
    content: `weather ${CARD_TRAILER}`,
    plainContent: `weather ${PLAIN_TRAILER}`,
    card: fixedCard('get_weather', ctx.toolCallId),
  })),
}));
vi.mock('@/lib/services/currency-tool-service', async (importOriginal) => ({
  ...(await importOriginal<CurrencyToolServiceModule>()),
  executeCurrencyTool: vi.fn(async (_args: unknown, ctx: { toolCallId: string }) => ({
    ...outcome,
    content: `currency ${CARD_TRAILER}`,
    plainContent: `currency ${PLAIN_TRAILER}`,
    card: fixedCard('convert_currency', ctx.toolCallId),
  })),
}));
vi.mock('@/lib/services/time-tool-service', async (importOriginal) => ({
  ...(await importOriginal<TimeToolServiceModule>()),
  executeTimeTool: vi.fn((_args: unknown, ctx: { toolCallId: string }) => ({
    ...outcome,
    content: `time ${CARD_TRAILER}`,
    plainContent: `time ${PLAIN_TRAILER}`,
    card: fixedCard('world_time', ctx.toolCallId),
  })),
}));
vi.mock('@/lib/services/stock-quote/stock-quote-tool-service', async (importOriginal) => ({
  ...(await importOriginal<StockQuoteToolServiceModule>()),
  executeStockQuoteTool: vi.fn(async (_args: unknown, ctx: { toolCallId: string }) => ({
    ...outcome,
    content: `stock ${CARD_TRAILER}`,
    plainContent: `stock ${PLAIN_TRAILER}`,
    card: fixedCard('get_stock_quote', ctx.toolCallId),
  })),
}));

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { createWeatherToolDefinition } from '@/lib/services/weather-tool-service';
import { createCurrencyToolDefinition } from '@/lib/services/currency-tool-service';
import { createTimeToolDefinition } from '@/lib/services/time-tool-service';
import { createStockQuoteToolDefinition } from '@/lib/services/stock-quote/stock-quote-tool-service';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const TOOLS = [
  { name: 'get_weather', definition: createWeatherToolDefinition(), kind: 'answer-ui.v1' },
  { name: 'convert_currency', definition: createCurrencyToolDefinition(), kind: 'answer-ui.v1' },
  { name: 'world_time', definition: createTimeToolDefinition(), kind: 'answer-ui.v1' },
  { name: 'get_stock_quote', definition: createStockQuoteToolDefinition(), kind: 'stock-quote.v1' },
] as const;

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
}

function toolCallStream(name: string) {
  return stream([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: `call-${name}`,
                type: 'function',
                function: { name, arguments: '{}' },
              },
            ],
          },
          index: 0,
        },
      ],
      model: 'fixture-model',
    },
    { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }], model: 'fixture-model' },
  ]);
}

function finalAnswerStream(text: string) {
  return stream([
    { choices: [{ delta: { content: text }, index: 0 }], model: 'fixture-model' },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'fixture-model' },
  ]);
}

function makeProcessed(
  tool: (typeof TOOLS)[number],
  surface: 'web' | 'cli',
  supported: string[] | undefined,
): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: surface,
    requestId: `fixture-${tool.name}`,
    chatRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'Give me the live figures.' }],
      stream: true,
      ...(supported ? { x_interactive_cards: { supported, canRespond: false } } : {}),
    },
    conversationId: undefined,
    requestedModel: 'fixture-model',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'Give me the live figures.' }],
      max_tokens: 512,
      stream: true,
      tools: [tool.definition],
    },
  } as ProcessedRequest;
}

async function collect(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of generator) output += decoder.decode(chunk);
  return output;
}

function cardsIn(output: string) {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .flatMap((line) => {
      const payload = JSON.parse(line.slice('data: '.length)) as {
        choices?: Array<{ delta?: { x_interactive_card?: unknown } }>;
      };
      const card = parseInteractiveCardDelta(payload.choices?.[0]?.delta?.x_interactive_card);
      return card ? [card] : [];
    });
}

/** What the model read as the tool result on the step after the call. */
function toolResultSeenByModel(): string {
  const request = provider.stream.mock.calls[1]?.[2] as
    { messages?: Array<{ role: string; content?: unknown }> } | undefined;
  return JSON.stringify((request?.messages ?? []).filter((message) => message.role === 'tool'));
}

describe.each(TOOLS)('live data tool $name in the tool loop', (tool) => {
  beforeEach(() => {
    provider.stream.mockReset();
    provider.stream
      .mockResolvedValueOnce(toolCallStream(tool.name))
      .mockResolvedValueOnce(finalAnswerStream('Done.'));
  });

  it('draws the card and keeps the on-screen trailer when the client declared the kind', async () => {
    const output = await collect(
      runToolLoop(makeProcessed(tool, 'web', [tool.kind]), { approvalMode: 'auto' }),
    );

    expect(cardsIn(output)).toHaveLength(1);
    expect(toolResultSeenByModel()).toContain(CARD_TRAILER);
    expect(toolResultSeenByModel()).not.toContain(PLAIN_TRAILER);
  });

  it.each([
    ['a client that declared no card kinds', 'cli' as const, undefined],
    ['a client that declared other kinds only', 'web' as const, ['clarify.v1']],
  ])('sends no card and the plain figures to %s', async (_label, surface, supported) => {
    const output = await collect(
      runToolLoop(makeProcessed(tool, surface, supported), { approvalMode: 'auto' }),
    );

    expect(cardsIn(output)).toEqual([]);
    expect(toolResultSeenByModel()).toContain(PLAIN_TRAILER);
    expect(toolResultSeenByModel()).not.toContain(CARD_TRAILER);
    expect(output).toContain('Done.');
  });
});
