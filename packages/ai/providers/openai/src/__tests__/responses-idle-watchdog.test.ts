import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  LONG_REASONING_STREAM_IDLE_TIMEOUT_MS,
} from '@agiworkforce/provider-runtime';
import {
  getLongReasoningEffortStep,
  getProviderDefaultModel,
  listCanonicalModels,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';

import { createOpenAIAdapter } from '../index';

const REASONING_GAP_MS = DEFAULT_STREAM_IDLE_TIMEOUT_MS - 10_000;
const REASONING_ITEMS = 4;

interface ScriptedBody {
  body: ReadableStream<Uint8Array>;
  send: (event: Record<string, unknown>) => void;
  end: () => void;
}

function scriptedBody(): ScriptedBody {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(self) {
      controller = self;
    },
  });
  return {
    body,
    send: (event) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)),
    end: () => {
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  };
}

function reasoningItem(type: 'added' | 'done', index: number): Record<string, unknown> {
  return {
    type: `response.output_item.${type}`,
    output_index: index,
    sequence_number: index * 2 + (type === 'done' ? 2 : 1),
    item: { type: 'reasoning', id: `rs_${index}`, summary: [] },
  };
}

function adapterOver(body: ReadableStream<Uint8Array>) {
  return createOpenAIAdapter({
    apiKey: 'test-key',
    fetch: (async () =>
      new Response(body, {
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'x-request-id': 'req_idle' },
      })) as typeof fetch,
  });
}

function request(): ChatRequest {
  const model = getProviderDefaultModel('openai');
  expect(model).not.toBeNull();
  return {
    model: model!,
    messages: [{ role: 'user', content: 'Build a long page.' }],
    effort: 'max',
    maxOutputTokens: 8192,
  };
}

async function collect(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const chunks: StreamChunk[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
}

describe('OpenAI Responses idle watchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts reasoning items the model sends as activity, so long reasoning is not cut', async () => {
    const provider = scriptedBody();
    const collected = collect(
      adapterOver(provider.body).stream(request(), new AbortController().signal),
    );
    provider.send({
      type: 'response.created',
      sequence_number: 0,
      response: { id: 'resp_1', status: 'in_progress', output: [] },
    });
    for (let index = 0; index < REASONING_ITEMS; index += 1) {
      await vi.advanceTimersByTimeAsync(REASONING_GAP_MS);
      provider.send(reasoningItem('added', index));
      await vi.advanceTimersByTimeAsync(REASONING_GAP_MS);
      provider.send(reasoningItem('done', index));
    }
    provider.send({
      type: 'response.output_text.delta',
      output_index: REASONING_ITEMS,
      content_index: 0,
      item_id: 'msg_1',
      sequence_number: 100,
      delta: '<!doctype html>',
    });
    provider.send({
      type: 'response.completed',
      sequence_number: 101,
      response: { id: 'resp_1', status: 'completed', output: [] },
    });
    provider.end();
    await vi.advanceTimersByTimeAsync(0);

    const chunks = await collected;

    expect(chunks.filter((chunk) => chunk.type === 'error')).toEqual([]);
    expect(chunks).toContainEqual({ type: 'text-delta', delta: '<!doctype html>' });
    expect(chunks.at(-1)).toEqual({ type: 'stop', reason: 'end_turn' });
  });

  it('still ends a stream that truly goes quiet', async () => {
    const provider = scriptedBody();
    const collected = collect(
      adapterOver(provider.body).stream(
        { ...request(), effort: 'low' },
        new AbortController().signal,
      ),
    );
    provider.send({
      type: 'response.created',
      sequence_number: 0,
      response: { id: 'resp_2', status: 'in_progress', output: [] },
    });
    provider.send(reasoningItem('added', 0));
    await vi.advanceTimersByTimeAsync(DEFAULT_STREAM_IDLE_TIMEOUT_MS + 1_000);

    const chunks = await collected;

    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'error',
        message: expect.stringContaining(`${DEFAULT_STREAM_IDLE_TIMEOUT_MS}ms`),
      }),
    );
    expect(chunks.at(-1)).toEqual({ type: 'stop', reason: 'error' });
  });
});

describe('OpenAI Responses idle watchdog for a long silent think', () => {
  const SILENT_THINK_MS = 150_000;
  const longThinker = listCanonicalModels().find(
    (model) => model.provider === 'openai' && getLongReasoningEffortStep(model.id, 'max') !== null,
  );
  if (!longThinker) throw new Error('the catalogue has no OpenAI model that thinks long at max');

  function longRequest(): ChatRequest {
    return { ...request(), model: longThinker!.id, effort: 'max' };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('hands the stream on as soon as the response is created, and does not cut a 150 s silent think', async () => {
    expect(SILENT_THINK_MS).toBeGreaterThan(DEFAULT_STREAM_IDLE_TIMEOUT_MS);
    expect(SILENT_THINK_MS).toBeLessThan(LONG_REASONING_STREAM_IDLE_TIMEOUT_MS);
    const provider = scriptedBody();
    const seen: StreamChunk[] = [];
    const collected = (async () => {
      for await (const chunk of adapterOver(provider.body).stream(
        longRequest(),
        new AbortController().signal,
      )) {
        seen.push(chunk);
      }
    })();
    provider.send({
      type: 'response.created',
      sequence_number: 0,
      response: { id: 'resp_long', status: 'in_progress', model: longThinker!.id, output: [] },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen[0]).toMatchObject({ type: 'response-meta', id: 'resp_long' });

    await vi.advanceTimersByTimeAsync(SILENT_THINK_MS);
    provider.send({
      type: 'response.output_text.delta',
      output_index: 0,
      content_index: 0,
      item_id: 'msg_1',
      sequence_number: 5,
      delta: 'Answer.',
    });
    provider.send({
      type: 'response.completed',
      sequence_number: 6,
      response: { id: 'resp_long', status: 'completed', output: [] },
    });
    provider.end();
    await vi.advanceTimersByTimeAsync(0);
    await collected;

    expect(seen.filter((chunk) => chunk.type === 'error')).toEqual([]);
    expect(seen).toContainEqual({ type: 'text-delta', delta: 'Answer.' });
  });

  it('still ends a long-think stream that stays quiet past its longer allowance', async () => {
    const provider = scriptedBody();
    const collected = (async () => {
      const chunks: StreamChunk[] = [];
      for await (const chunk of adapterOver(provider.body).stream(
        longRequest(),
        new AbortController().signal,
      )) {
        chunks.push(chunk);
      }
      return chunks;
    })();
    provider.send({
      type: 'response.created',
      sequence_number: 0,
      response: { id: 'resp_dead', status: 'in_progress', model: longThinker!.id, output: [] },
    });
    await vi.advanceTimersByTimeAsync(LONG_REASONING_STREAM_IDLE_TIMEOUT_MS + 1_000);

    expect(await collected).toContainEqual(
      expect.objectContaining({
        type: 'error',
        message: expect.stringContaining(`${LONG_REASONING_STREAM_IDLE_TIMEOUT_MS}ms`),
      }),
    );
  });
});
